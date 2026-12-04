```arch {#arch1}
service api "API"
service db "DB"
```

```md {#card group=g}
card
```

```md {#doc}
doc
```

```edges {#links}
// comments are allowed
arch1.api --> card "calls" "HTTPS"
card -.-> doc --> arch1
card & doc --> arch1.db hue=teal quiet
doc --> g: grouped words
doc --- card via="320,180"
```
