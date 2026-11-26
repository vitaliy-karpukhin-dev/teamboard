"""Add subcards and their photos."""

from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "subcards",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("card_id", sa.Integer, sa.ForeignKey("cards.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("photo_type", sa.String(32), nullable=True),
        sa.Column("photo_data", sa.LargeBinary, nullable=True),
        sa.Column("photo_version", sa.Integer, nullable=False),
    )
    op.create_index("ix_subcards_card_id", "subcards", ["card_id"])


def downgrade() -> None:
    op.drop_table("subcards")
