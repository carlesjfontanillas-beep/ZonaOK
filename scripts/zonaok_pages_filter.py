"""Only explicitly reviewed operational state is excluded from Pages refresh."""
INTERNAL = frozenset({
    "imports/actes-live-state.json",
    "imports/classificacions-block-state.json",
})

def needs_deploy(paths):
    return any(path not in INTERNAL for path in paths)

if __name__ == "__main__":
    import sys
    paths = [p.decode("utf-8", "surrogateescape") for p in sys.stdin.buffer.read().split(b"\x00") if p]
    print("true" if needs_deploy(paths) else "false")
