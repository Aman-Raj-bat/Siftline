import time


def wait_for(check, timeout: float = 5.0):
    """Poll until check() is truthy. For work done on background threads."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if result := check():
            return result
        time.sleep(0.02)
    raise AssertionError("Timed out waiting for a condition")


def run_jobs(client) -> list[dict]:
    """Wait for all collection jobs to finish and return them, newest first."""
    def finished():
        jobs = client.get("/api/collection/jobs").json()["items"]
        return jobs if jobs and all(j["status"] in ("succeeded", "failed") for j in jobs) else None

    return wait_for(finished)
