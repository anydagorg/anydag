group gcp "Cloud" {
  group run "Run" {
    service api "API"
  }
  db store "Store"
}
api --> store
api --> gcp "inside it, two levels up"
run --> api
gcp --> run
store --> run
