"""Alembic environment. The app passes its own connection; the CLI opens one."""

from alembic import context

from app.database.session import get_engine
from app.models import Base


def run(connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        render_as_batch=connection.dialect.name == "sqlite",
        # The FTS5 tables are managed in app/database/fts.py.
        include_name=lambda name, type_, _: not (type_ == "table" and name.startswith("content_fts")),
    )
    with context.begin_transaction():
        context.run_migrations()


given = context.config.attributes.get("connection")
if given is not None:
    run(given)
else:
    with get_engine().begin() as connection:
        run(connection)
