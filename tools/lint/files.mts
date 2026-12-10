import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

interface WalkOptions {
  skip?: (path: string) => boolean;
  onSymlink?: (path: string) => void;
}

export function walkFiles(
  root: string,
  start: string,
  { skip = () => false, onSymlink = () => {} }: WalkOptions = {},
): string[] {
  const files: string[] = [];

  function visit(path: string): void {
    if (skip(path)) return;
    for (const entry of readdirSync(join(root, path), { withFileTypes: true })) {
      const child = `${path}/${entry.name}`;
      if (entry.isDirectory()) visit(child);
      else if (!skip(child)) {
        if (entry.isFile()) files.push(child);
        else if (entry.isSymbolicLink() && lstatSync(join(root, child)).isSymbolicLink()) {
          onSymlink(child);
        }
      }
    }
  }

  const info = lstatSync(join(root, start), { throwIfNoEntry: false });
  if (info?.isDirectory()) visit(start);
  else if (info?.isSymbolicLink()) onSymlink(start);
  return files.sort();
}
