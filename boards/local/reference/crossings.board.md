---
title: Crossings
theme: paper
---

```sketch {#web x=0 y=0}
box web "Web app" w=170 h=76
```

```sketch {#mobile x=0 y=200}
box mobile "Mobile app" w=170 h=76
```

```sketch {#admin x=0 y=400}
box admin "Admin" w=170 h=76
```

```sketch {#orders x=460 y=0}
box orders "Orders" w=170 h=76
```

```sketch {#billing x=460 y=200}
box billing "Billing" w=170 h=76
```

```sketch {#mail x=460 y=400}
box mail "Mail" w=170 h=76
```

```sketch {#pg x=920 y=0}
box pg "Postgres" w=170 h=76
```

```sketch {#redis x=920 y=200}
box redis "Redis" w=170 h=76
```

```sketch {#log x=920 y=400}
box log "Audit log" w=170 h=76
```

```edges {#links}
web --> billing
web --> mail
mobile --> orders
mobile --> mail
admin --> orders
admin --> billing
orders --> redis
orders --> log
billing --> pg
mail --> pg
mail --> redis
```
