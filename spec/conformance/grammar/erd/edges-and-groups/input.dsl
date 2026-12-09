group outer "Outer" hue=teal {
  entity a "A"
  group inner "Inner" {
    entity b "B"
  }
}
entity c "C"
entity d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
