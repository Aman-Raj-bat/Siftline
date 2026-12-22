"""Outbound HTTP for collectors: SSRF-safe, size-limited, rate-limited, with retries.

Feed URLs are typed in by a person and may redirect anywhere, so checking the URL once
is not enough. The check runs inside the connection layer: every connection (including
each redirect hop) resolves the host, refuses non-public addresses, and then connects to
the exact address that was checked, so a DNS answer cannot change in between.
"""

import ipaddress
import logging
import random
import socket
import ssl
import threading
import time
from urllib.parse import urlsplit

import httpcore
import httpx

from app import __version__
from app.core.config import get_config

log = logging.getLogger("siftline.net")

USER_AGENT = f"Siftline/{__version__} (personal research reader)"
MAX_BYTES = 8 * 1024 * 1024
RETRY_STATUSES = {429, 500, 502, 503, 504}
MAX_RETRY_WAIT = 20.0


class UnsafeURL(ValueError):
    """The URL points somewhere a collector must not go."""


class FetchError(RuntimeError):
    """A request failed for good; the message is written for the person reading it."""


def _is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address):
        # ::ffff:127.0.0.1, 2002:7f00:1:: and 64:ff9b::7f00:1 all hide an IPv4 target.
        embedded = ip.ipv4_mapped or ip.sixtofour
        if embedded is None and ip in ipaddress.ip_network("64:ff9b::/96"):
            embedded = ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
        if embedded is not None:
            return _is_public(str(embedded))
    return ip.is_global and not ip.is_multicast


def resolve_public(host: str, port: int) -> str:
    """Return one address for host, refusing if any answer is private or reserved."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError) as exc:
        raise FetchError(f"Could not find the server “{host}”. Check the address.") from exc
    # Prefer IPv4: many home networks advertise IPv6 without a working route.
    infos.sort(key=lambda info: info[0] != socket.AF_INET)
    addresses = [str(info[4][0]) for info in infos]
    if not get_config().allow_private_feeds:
        for address in addresses:
            if not _is_public(address):
                raise UnsafeURL(
                    f"“{host}” points to a private or local network address, which is blocked."
                )
    return addresses[0]


def validate_public_url(url: str) -> str:
    """Check the shape of a user-supplied URL, then that its host is public."""
    url = url.strip()
    if len(url) > 2000:
        raise UnsafeURL("That URL is too long.")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as exc:
        raise UnsafeURL("That is not a valid URL.") from exc
    if parts.scheme not in ("http", "https"):
        raise UnsafeURL("The URL must start with http:// or https://.")
    if not parts.hostname:
        raise UnsafeURL("The URL is missing a site name.")
    if parts.username or parts.password:
        raise UnsafeURL("URLs containing a username or password are not accepted.")
    if port not in (None, 80, 443, 8080, 8443):
        raise UnsafeURL(f"Port {port} is not allowed for feeds.")
    resolve_public(parts.hostname, port or (443 if parts.scheme == "https" else 80))
    return url


class _GuardedBackend(httpcore.SyncBackend):
    """Connects only to addresses that passed resolve_public()."""

    def connect_tcp(self, host, port, timeout=None, local_address=None, socket_options=None):
        address = resolve_public(host, port)
        # TLS still uses the original hostname for SNI and certificate checks.
        return super().connect_tcp(address, port, timeout, local_address, socket_options)


class _GuardedTransport(httpx.HTTPTransport):
    def __init__(self) -> None:
        super().__init__(trust_env=False)
        self._pool.close()
        self._pool = httpcore.ConnectionPool(
            ssl_context=ssl.create_default_context(),
            max_connections=8,
            max_keepalive_connections=4,
            keepalive_expiry=15,
            network_backend=_GuardedBackend(),
        )


class _HostThrottle:
    """Spaces out requests to the same host."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._next: dict[str, float] = {}

    def wait(self, host: str, interval: float) -> None:
        with self._lock:
            now = time.monotonic()
            start = max(now, self._next.get(host, 0.0))
            self._next[host] = start + interval
        if start > now:
            time.sleep(start - now)


_throttle = _HostThrottle()


class Fetcher:
    """The only HTTP client connectors use. Pass a transport to fake the network in tests."""

    def __init__(self, transport: httpx.BaseTransport | None = None, retries: int = 2):
        self.retries = retries
        self._sleep = time.sleep if transport is None else (lambda _s: None)
        self._throttled = transport is None
        self._client = httpx.Client(
            transport=transport or _GuardedTransport(),
            timeout=httpx.Timeout(20, connect=10),
            follow_redirects=True,
            max_redirects=5,
            headers={"User-Agent": USER_AGENT},
            trust_env=False,
        )

    def __enter__(self) -> "Fetcher":
        return self

    def __exit__(self, *_: object) -> None:
        self._client.close()

    def get(
        self,
        url: str,
        *,
        params: dict | None = None,
        headers: dict | None = None,
        min_interval: float = 0.0,
    ) -> httpx.Response:
        host = urlsplit(url).hostname or url
        for attempt in range(self.retries + 1):
            if self._throttled and min_interval:
                _throttle.wait(host, min_interval)
            wait = min(2**attempt + random.random(), MAX_RETRY_WAIT)
            try:
                response = self._read(url, params, headers)
            except UnsafeURL as exc:
                raise FetchError(str(exc)) from exc
            except httpx.TooManyRedirects as exc:
                raise FetchError(f"{host} redirected too many times.") from exc
            except httpx.TimeoutException as exc:
                error = FetchError(f"{host} took too long to respond.")
                cause: Exception = exc
            except httpx.TransportError as exc:
                error = FetchError(f"Could not connect to {host}.")
                cause = exc
            else:
                if response.status_code < 400:
                    return response
                error = self._status_error(host, response)
                cause = error
                retry_after = response.headers.get("retry-after", "")
                if retry_after.isdigit():
                    if int(retry_after) > MAX_RETRY_WAIT:
                        raise error  # Asked to stay away for a while: respect it.
                    wait = float(retry_after)
                if response.status_code not in RETRY_STATUSES:
                    raise error
            if attempt == self.retries:
                raise error from cause
            log.info("Retrying %s after: %s", host, error)
            self._sleep(wait)
        raise AssertionError("unreachable")

    def _read(self, url: str, params: dict | None, headers: dict | None) -> httpx.Response:
        with self._client.stream("GET", url, params=params, headers=headers) as response:
            body = bytearray()
            for chunk in response.iter_bytes():
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise FetchError("The response was larger than 8 MB, so it was not read.")
            kept = {
                k: v
                for k, v in response.headers.items()
                if k.lower() not in ("content-encoding", "content-length", "transfer-encoding")
            }
            return httpx.Response(
                response.status_code, headers=kept, content=bytes(body), request=response.request
            )

    @staticmethod
    def _status_error(host: str, response: httpx.Response) -> FetchError:
        status = response.status_code
        if status == 429 or (status == 403 and response.headers.get("x-ratelimit-remaining") == "0"):
            return FetchError(f"{host} rate limit reached. Siftline will try again next run.")
        if status in (401, 403):
            return FetchError(f"{host} refused access (HTTP {status}).")
        if status in (404, 410):
            return FetchError(f"Nothing was found at that address (HTTP {status}).")
        return FetchError(f"{host} returned an error (HTTP {status}).")
