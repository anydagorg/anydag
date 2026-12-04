actor c "Customer"
system shop "Shop" {
  usecase buy "Buy"
  usecase pay "Pay"
}
c --> buy
buy ..> pay "include"
