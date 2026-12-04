service api "API" "node 24" done async bold icon=server w=320 {
  http "HTTP 8080"
  grpc
}
db pg "Postgres" external italic
api.http --> pg "SQL" quiet hue=coral
