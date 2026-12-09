person u "User"
system s "Shop" {
  container web "Web" "react"
  container db "DB" "postgres"
}
u --> web "uses" "HTTPS"
web --> db "reads" "SQL"
