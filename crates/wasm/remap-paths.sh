#!/bin/sh
# Cargo runs this in place of the compiler, with the compiler and its arguments. Panic messages of the .wasm carry
# source paths, so the folders outside the repository get one name on every machine: equal sources, equal bytes.
case " $* " in
*" wasm32-unknown-unknown "*) ;;
*) exec "$@" ;;
esac

# The standard library has local paths only where the rust-src component is installed.
commit=$("$1" -vV | sed -n 's/^commit-hash: //p')
set -- "$@" "--remap-path-prefix=$("$1" --print sysroot)/lib/rustlib/src/rust=/rustc/$commit"

# Where Cargo keeps downloaded crates, taken from the source file that it passes.
for arg in "$@"; do
  case $arg in
  */registry/src/*.rs) exec "$@" "--remap-path-prefix=${arg%%/registry/src/*}=/cargo" ;;
  esac
done
exec "$@"
