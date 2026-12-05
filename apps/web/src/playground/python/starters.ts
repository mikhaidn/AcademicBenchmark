/** Starter programs, one or more per Intro programming unit. All original. */
export interface Starter {
  id: string;
  unit: string;
  title: string;
  code: string;
  stdin?: string;
}

export const STARTERS: Starter[] = [
  {
    id: "hello",
    unit: "Basics",
    title: "Variables and arithmetic",
    code: `# Change the numbers and run again (Ctrl+Enter).
price = 4.50
count = 3
total = price * count
print("Total:", total)

# // is whole-number division, % is the remainder.
minutes = 135
print(minutes // 60, "hours and", minutes % 60, "minutes")
`,
  },
  {
    id: "conditionals",
    unit: "Basics",
    title: "Conditionals with input()",
    stdin: "17\n",
    code: `# input() reads one line from the Input box on the right.
age = int(input("How old are you? "))

if age >= 18:
    print("You can vote.")
elif age >= 16:
    print("You can pre-register in some places.")
else:
    print("Not yet:", 18 - age, "years to go.")
`,
  },
  {
    id: "loops",
    unit: "Basics",
    title: "Loops: a times table",
    code: `n = 7
for i in range(1, 11):
    print(f"{n} x {i:2} = {n * i:3}")

# A while loop that halves until it drops below 1.
x = 100
steps = 0
while x >= 1:
    x = x / 2
    steps += 1
print("Halved", steps, "times")
`,
  },
  {
    id: "functions",
    unit: "Structure",
    title: "Functions",
    code: `def area(width, height=1):
    """Area of a rectangle; height defaults to 1."""
    return width * height

def describe(shape, a):
    print(f"A {shape} with area {a}")

describe("rectangle", area(3, 4))
describe("strip", area(5))

# Variables inside a function are local.
def bump(value):
    value = value + 1
    return value

v = 10
bump(v)
print("v is still", v)
`,
  },
  {
    id: "lists",
    unit: "Structure",
    title: "Lists and slices",
    code: `scores = [72, 88, 95, 61, 79, 90]
print("First:", scores[0], "Last:", scores[-1])
print("Middle four:", scores[1:5])
print("Highest:", max(scores), "Average:", sum(scores) / len(scores))

passing = [s for s in scores if s >= 75]
print("Passing:", passing)

scores.sort()
print("Sorted:", scores)
`,
  },
  {
    id: "plotting",
    unit: "Structure",
    title: "Plotting data (matplotlib)",
    code: `# Loads numpy and matplotlib the first time (a few MB).
import numpy as np
import matplotlib.pyplot as plt

t = np.linspace(0, 4, 100)
height = 20 * t - 4.9 * t**2

plt.plot(t, height, label="ball")
plt.axhline(0, color="gray", linewidth=0.8)
plt.xlabel("time (s)")
plt.ylabel("height (m)")
plt.title("A ball thrown up at 20 m/s")
plt.legend()
plt.show()

print("Peak height:", round(height.max(), 1), "m")
`,
  },
  {
    id: "debug",
    unit: "Debugging",
    title: "Find the bug",
    code: `# This should print the sum of 1 through 10 (which is 55).
# It doesn't. Add print() calls to trace it, then fix it.
total = 0
for i in range(1, 10):
    total = total + i
print("Sum:", total)

# And this should find the largest number, but crashes on an empty list.
def largest(nums):
    best = nums[0]
    for n in nums:
        if n > best:
            best = n
    return best

print(largest([3, 9, 2]))
print(largest([]))
`,
  },
  {
    id: "turtle-free",
    unit: "Free",
    title: "Empty file",
    code: `# Write anything you like.
`,
  },
];
