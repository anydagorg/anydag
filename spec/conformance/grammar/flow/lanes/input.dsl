lane ops "Ops" hue=ochre {
  step a "Receive"
  decision b "Valid?"
}
lane dev "Dev" {
  step c "Fix"
}
a --> b
b --> c "no"
