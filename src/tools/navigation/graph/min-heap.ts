// Binary min-heap with a custom comparator: the open set of the A* searches. push and pop are
// O(log n). There is no decrease-key: a search pushes a node again and skips stale entries on pop.

export class MinHeap<T> {
  private readonly items: T[] = [];

  constructor(private readonly compare: (first: T, second: T) => number) {}

  get size(): number {
    return this.items.length;
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  push(item: T): void {
    this.items.push(item);
    this.siftUp(this.items.length - 1);
  }

  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (last !== undefined && this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  /** Whether the item at `index` sorts before the one at `other` (false when either is missing). */
  private precedes(index: number, other: number): boolean {
    const item = this.items[index];
    const otherItem = this.items[other];
    return item !== undefined && otherItem !== undefined && this.compare(item, otherItem) < 0;
  }

  private swap(index: number, other: number): void {
    const item = this.items[index];
    const otherItem = this.items[other];
    if (item === undefined || otherItem === undefined) return;
    this.items[index] = otherItem;
    this.items[other] = item;
  }

  private siftUp(start: number): void {
    let index = start;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.precedes(index, parent)) return;
      this.swap(index, parent);
      index = parent;
    }
  }

  private siftDown(start: number): void {
    let index = start;
    for (;;) {
      const left = index * 2 + 1;
      let smallest = index;
      if (this.precedes(left, smallest)) smallest = left;
      if (this.precedes(left + 1, smallest)) smallest = left + 1;
      if (smallest === index) return;
      this.swap(index, smallest);
      index = smallest;
    }
  }
}
