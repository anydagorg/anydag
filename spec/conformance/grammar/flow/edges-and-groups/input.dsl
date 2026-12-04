group outer "Outer" hue=teal {
  step a "A"
  group inner "Inner" {
    step b "B"
  }
}
decision c "C"
step d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
