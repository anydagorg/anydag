service a "A"
group g "One" {
  service b "B"
  group g "Inner" {
    service c "C"
  }
}
group a "Named like a card" {
  service d "D"
}
group g "Again" {
  service e "E"
}
service g "Named like a group"
b --> c
