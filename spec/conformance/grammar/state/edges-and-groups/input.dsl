group outer "Outer" hue=teal {
  state a "A"
  group inner "Inner" {
    state b "B"
  }
}
state c "C"
state d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
