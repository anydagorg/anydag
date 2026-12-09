group outer "Outer" hue=teal {
  box a "A"
  group inner "Inner" {
    box b "B"
  }
}
circle c "C"
box d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
