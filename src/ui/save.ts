/** Gives the reader a file. The page makes it on the spot, no server takes part. */
export function save(name: string, data: Blob): void {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
