---
title: "Twenty-Three People in a Room"
tags: [Probability, Math]
---

Put 23 people in a room. What are the odds that two of them share a birthday?

It sounds like it should be small. It isn't: the chance is just over **50%**. With 70 people, it's **99.9%**.

## Why it feels wrong

When we hear the question, we instinctively compare everyone else to *our own* birthday. The chance that one of the 22 other people shares yours really is small, about 5.9%.

But the question is about *any* pair. Twenty-three people form 23 × 22 / 2 = **253 pairs**, and every pair is another chance for a match.

## The math

Assume 365 equally likely birthdays. It's easier to compute the chance that *nobody* shares a birthday and subtract it from 1. The first person can have any birthday, the second has 364 safe days out of 365, the third has 363, and so on:

```plaintext
P(no match) = 365/365 × 364/365 × 363/365 × ... × (365 − n + 1)/365
```

| People | Chance of a shared birthday |
|:-------|----------------------------:|
| 10     | 11.7%                       |
| 23     | 50.7%                       |
| 30     | 70.6%                       |
| 50     | 97.0%                       |
| 70     | 99.9%                       |

## Checking it with a simulation

If you don't trust the formula, a few lines of Python will do:

```python
import random

def shared_birthday(n, trials=100_000):
    hits = 0
    for _ in range(trials):
        birthdays = [random.randrange(365) for _ in range(n)]
        hits += len(set(birthdays)) < n
    return hits / trials

for n in (10, 23, 30, 50, 70):
    print(f"{n:>2} people: {shared_birthday(n):.1%}")
```

## Beyond parties

The same math tells you how quickly random IDs collide. A 32-bit hash has over 4 billion possible values, yet after only about **77,000** items there's already a 50% chance that two of them collide. That's one reason [UUIDs](https://en.wikipedia.org/wiki/Universally_unique_identifier) are 128 bits long.
