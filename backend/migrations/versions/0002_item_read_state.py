"""remember when an item was opened"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Adding a nullable column is safe in place: no rows are rewritten, and every item starts unread.
    op.add_column("content_items", sa.Column("read_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("content_items", "read_at")
