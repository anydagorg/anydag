group phone "Sign in" x=0 y=0 w=320 h=456 {
  text welcome "Welcome back" x=24 y=56 w=272
  input email "you@example.com" x=24 y=112 w=272
  input pw "Password" x=24 y=168 w=272
  button go "Continue" x=24 y=232 w=272
  text forgot "Forgotten it?" x=24 y=296 w=272
}
group empty "Nothing yet" x=384 y=0 w=320 h=456 {
  img art "Art" "an illustration goes here" x=24 y=56 w=272 h=176
  text sorry "No sessions yet" x=24 y=256 w=272
  button start "Start one" x=24 y=304 w=272
}
go --> empty "signs in"
