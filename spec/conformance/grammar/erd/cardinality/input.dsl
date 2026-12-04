entity user { id uuid pk; email text }
entity post { id uuid pk; author_id fk; title text }
user ||--o{ post "writes"
post }o..|| user
