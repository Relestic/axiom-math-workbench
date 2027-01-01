"""Coordinate generation requests inside the single-process local workstation."""

from threading import Lock

# Keep the number of locks bounded even as books and cards are added or deleted.
_locks = tuple(Lock() for _ in range(64))


def generation_lock(key):
    """Hold through commit so a double-click can reuse the first result."""
    return _locks[hash(key) % len(_locks)]
