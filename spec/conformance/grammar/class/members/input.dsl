interface Repo "Repo" { +find(id) Item; +save(item) void }
class SqlRepo "SqlRepo" { -pool: Pool; +find(id) Item }
abstract Base "Base"
SqlRepo ..|> Repo
SqlRepo --|> Base
Base *-- Repo
