import type { ComponentProps } from "react";

/** For Button's `as`: saves the file instead of opening it as a page of the app. */
export function DownloadLink({ href, className, children, ...rest }: ComponentProps<"a">) {
  return <a href={href} className={className} aria-label={rest["aria-label"]} download>{children}</a>;
}
