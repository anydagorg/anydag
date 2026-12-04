group outer "Outer" hue=teal {
  container a "A"
  group inner "Inner" {
    container b "B"
  }
}
person c "C"
container d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
