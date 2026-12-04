group outer "Outer" hue=teal {
  service a "A"
  group inner "Inner" {
    service b "B"
  }
}
db c "C"
service d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
