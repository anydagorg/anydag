group outer "Outer" hue=teal {
  action a "A"
  group inner "Inner" {
    action b "B"
  }
}
decision c "C"
action d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
