import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LRUCache } from "../../src/utils/lru-cache";

describe("LRUCache", () => {
  describe("basic get/set/has/delete", () => {
    it("stores and retrieves values", () => {
      const cache = new LRUCache<string, number>(10);
      cache.set("a", 1);
      cache.set("b", 2);
      expect(cache.get("a")).toBe(1);
      expect(cache.get("b")).toBe(2);
    });

    it("returns undefined for missing keys", () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.get("nonexistent")).toBeUndefined();
    });

    it("has() returns true for existing keys", () => {
      const cache = new LRUCache<string, number>(10);
      cache.set("key", 42);
      expect(cache.has("key")).toBe(true);
    });

    it("has() returns false for missing keys", () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.has("key")).toBe(false);
    });

    it("delete() removes a key", () => {
      const cache = new LRUCache<string, number>(10);
      cache.set("key", 1);
      expect(cache.delete("key")).toBe(true);
      expect(cache.get("key")).toBeUndefined();
      expect(cache.size).toBe(0);
    });

    it("delete() returns false for missing keys", () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.delete("key")).toBe(false);
    });

    it("overwrites existing keys", () => {
      const cache = new LRUCache<string, number>(10);
      cache.set("a", 1);
      cache.set("a", 2);
      expect(cache.get("a")).toBe(2);
      expect(cache.size).toBe(1);
    });
  });

  describe("LRU eviction", () => {
    it("evicts least recently used entry when at capacity", () => {
      const cache = new LRUCache<string, number>(3);
      cache.set("a", 1);
      cache.set("b", 2);
      cache.set("c", 3);
      // Cache is full: [a, b, c]

      cache.set("d", 4); // Should evict "a"
      expect(cache.get("a")).toBeUndefined();
      expect(cache.get("b")).toBe(2);
      expect(cache.get("c")).toBe(3);
      expect(cache.get("d")).toBe(4);
    });

    it("accessing a key moves it to most-recently-used", () => {
      const cache = new LRUCache<string, number>(3);
      cache.set("a", 1);
      cache.set("b", 2);
      cache.set("c", 3);

      // Access "a" to make it most recently used
      cache.get("a");

      cache.set("d", 4); // Should evict "b" (now least recently used)
      expect(cache.get("a")).toBe(1); // Still here
      expect(cache.get("b")).toBeUndefined(); // Evicted
      expect(cache.get("d")).toBe(4);
    });

    it("setting an existing key does not increase size", () => {
      const cache = new LRUCache<string, number>(2);
      cache.set("a", 1);
      cache.set("b", 2);
      cache.set("a", 10); // Update existing
      expect(cache.size).toBe(2);
      expect(cache.get("a")).toBe(10);
      expect(cache.get("b")).toBe(2); // Still there
    });
  });

  describe("TTL expiry", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns value before TTL expires", () => {
      const cache = new LRUCache<string, number>(10, 5000);
      cache.set("key", 42);
      vi.advanceTimersByTime(4999);
      expect(cache.get("key")).toBe(42);
    });

    it("returns undefined after TTL expires", () => {
      const cache = new LRUCache<string, number>(10, 5000);
      cache.set("key", 42);
      vi.advanceTimersByTime(5001);
      expect(cache.get("key")).toBeUndefined();
    });

    it("has() returns false after TTL expires", () => {
      const cache = new LRUCache<string, number>(10, 5000);
      cache.set("key", 42);
      vi.advanceTimersByTime(5001);
      expect(cache.has("key")).toBe(false);
    });

    it("expired entries are cleaned up on access", () => {
      const cache = new LRUCache<string, number>(10, 1000);
      cache.set("key", 42);
      vi.advanceTimersByTime(1001);
      cache.get("key"); // triggers cleanup
      // Internal map should have removed the entry
      expect(cache.size).toBe(0);
    });
  });

  describe("clear()", () => {
    it("removes all entries", () => {
      const cache = new LRUCache<string, number>(10);
      cache.set("a", 1);
      cache.set("b", 2);
      cache.set("c", 3);
      cache.clear();
      expect(cache.size).toBe(0);
      expect(cache.get("a")).toBeUndefined();
      expect(cache.get("b")).toBeUndefined();
      expect(cache.get("c")).toBeUndefined();
    });
  });

  describe("size property", () => {
    it("reflects current number of entries", () => {
      const cache = new LRUCache<string, number>(10);
      expect(cache.size).toBe(0);
      cache.set("a", 1);
      expect(cache.size).toBe(1);
      cache.set("b", 2);
      expect(cache.size).toBe(2);
      cache.delete("a");
      expect(cache.size).toBe(1);
    });
  });
});
