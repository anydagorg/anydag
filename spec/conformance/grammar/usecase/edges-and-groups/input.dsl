group outer "Outer" hue=teal {
  usecase a "A"
  group inner "Inner" {
    usecase b "B"
  }
}
actor c "C"
usecase d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
