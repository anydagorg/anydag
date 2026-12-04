group outer "Outer" hue=teal {
  class a "A"
  group inner "Inner" {
    class b "B"
  }
}
interface c "C"
class d "D"
a --> b "calls"
b -.-> c
c --- d
a & b --> d
d -> a --> c "two" "hops"
