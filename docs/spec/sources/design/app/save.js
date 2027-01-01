// Gives the reader a file. The page makes it on the spot, no server takes part.
// Answers false when the reader does not want it after all. A browser never tells, so here it is always true.

export async function save(name, data, type = 'text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
