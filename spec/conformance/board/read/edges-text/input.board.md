```md {#a}
a
```

```md {#b}
b
```

```md {#why hue=teal}
## Why

- one
```

```md {#then}
then
```

```flow {#f}
step s "S"
```

```edges {#links}
a --> b text=why
a --> b "kept" text=why
a --> b text=gone
a --> b text=f
a --> then text=then
a --> why text=then --> b
```
