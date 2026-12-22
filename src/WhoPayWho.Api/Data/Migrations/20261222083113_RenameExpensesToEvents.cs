using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace WhoPayWho.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class RenameExpensesToEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder) =>
            migrationBuilder.Sql("""
                ALTER TABLE expenses RENAME TO events;
                ALTER SEQUENCE expenses_id_seq RENAME TO events_id_seq;
                ALTER TABLE events RENAME CONSTRAINT ck_expenses_total TO ck_events_total;
                ALTER TABLE events RENAME CONSTRAINT fk_expenses_groups_group_id TO fk_events_groups_group_id;
                ALTER INDEX ix_expenses_group_id RENAME TO ix_events_group_id;
                ALTER TABLE events RENAME CONSTRAINT pk_expenses TO pk_events;
                ALTER TABLE expense_items RENAME TO event_items;
                ALTER TABLE event_items RENAME COLUMN expense_id TO event_id;
                ALTER SEQUENCE expense_items_id_seq RENAME TO event_items_id_seq;
                ALTER TABLE event_items RENAME CONSTRAINT ck_expense_items_amount TO ck_event_items_amount;
                ALTER TABLE event_items RENAME CONSTRAINT fk_expense_items_expenses_expense_id TO fk_event_items_events_event_id;
                ALTER TABLE event_items RENAME CONSTRAINT fk_expense_items_memberships_membership_id TO fk_event_items_memberships_membership_id;
                ALTER INDEX ix_expense_items_expense_id RENAME TO ix_event_items_event_id;
                ALTER INDEX ix_expense_items_membership_id RENAME TO ix_event_items_membership_id;
                ALTER TABLE event_items RENAME CONSTRAINT pk_expense_items TO pk_event_items;
                ALTER TABLE expense_payments RENAME TO event_payments;
                ALTER TABLE event_payments RENAME COLUMN expense_id TO event_id;
                ALTER TABLE event_payments RENAME CONSTRAINT fk_expense_payments_expenses_expense_id TO fk_event_payments_events_event_id;
                ALTER TABLE event_payments RENAME CONSTRAINT fk_expense_payments_memberships_membership_id TO fk_event_payments_memberships_membership_id;
                ALTER INDEX ix_expense_payments_membership_id RENAME TO ix_event_payments_membership_id;
                ALTER TABLE event_payments RENAME CONSTRAINT pk_expense_payments TO pk_event_payments;
                ALTER TABLE expense_shares RENAME TO event_participants;
                ALTER TABLE event_participants RENAME COLUMN expense_id TO event_id;
                ALTER TABLE event_participants RENAME CONSTRAINT ck_expense_shares_covered_by TO ck_event_participants_covered_by;
                ALTER TABLE event_participants RENAME CONSTRAINT fk_expense_shares_expenses_expense_id TO fk_event_participants_events_event_id;
                ALTER TABLE event_participants RENAME CONSTRAINT fk_expense_shares_memberships_covered_by_id TO fk_event_participants_memberships_covered_by_id;
                ALTER TABLE event_participants RENAME CONSTRAINT fk_expense_shares_memberships_membership_id TO fk_event_participants_memberships_membership_id;
                ALTER INDEX ix_expense_shares_covered_by_id RENAME TO ix_event_participants_covered_by_id;
                ALTER INDEX ix_expense_shares_membership_id RENAME TO ix_event_participants_membership_id;
                ALTER TABLE event_participants RENAME CONSTRAINT pk_expense_shares TO pk_event_participants;
                """);

        protected override void Down(MigrationBuilder migrationBuilder) =>
            migrationBuilder.Sql("""
                ALTER TABLE events RENAME TO expenses;
                ALTER SEQUENCE events_id_seq RENAME TO expenses_id_seq;
                ALTER TABLE expenses RENAME CONSTRAINT ck_events_total TO ck_expenses_total;
                ALTER TABLE expenses RENAME CONSTRAINT fk_events_groups_group_id TO fk_expenses_groups_group_id;
                ALTER INDEX ix_events_group_id RENAME TO ix_expenses_group_id;
                ALTER TABLE expenses RENAME CONSTRAINT pk_events TO pk_expenses;
                ALTER TABLE event_items RENAME TO expense_items;
                ALTER TABLE expense_items RENAME COLUMN event_id TO expense_id;
                ALTER SEQUENCE event_items_id_seq RENAME TO expense_items_id_seq;
                ALTER TABLE expense_items RENAME CONSTRAINT ck_event_items_amount TO ck_expense_items_amount;
                ALTER TABLE expense_items RENAME CONSTRAINT fk_event_items_events_event_id TO fk_expense_items_expenses_expense_id;
                ALTER TABLE expense_items RENAME CONSTRAINT fk_event_items_memberships_membership_id TO fk_expense_items_memberships_membership_id;
                ALTER INDEX ix_event_items_event_id RENAME TO ix_expense_items_expense_id;
                ALTER INDEX ix_event_items_membership_id RENAME TO ix_expense_items_membership_id;
                ALTER TABLE expense_items RENAME CONSTRAINT pk_event_items TO pk_expense_items;
                ALTER TABLE event_payments RENAME TO expense_payments;
                ALTER TABLE expense_payments RENAME COLUMN event_id TO expense_id;
                ALTER TABLE expense_payments RENAME CONSTRAINT fk_event_payments_events_event_id TO fk_expense_payments_expenses_expense_id;
                ALTER TABLE expense_payments RENAME CONSTRAINT fk_event_payments_memberships_membership_id TO fk_expense_payments_memberships_membership_id;
                ALTER INDEX ix_event_payments_membership_id RENAME TO ix_expense_payments_membership_id;
                ALTER TABLE expense_payments RENAME CONSTRAINT pk_event_payments TO pk_expense_payments;
                ALTER TABLE event_participants RENAME TO expense_shares;
                ALTER TABLE expense_shares RENAME COLUMN event_id TO expense_id;
                ALTER TABLE expense_shares RENAME CONSTRAINT ck_event_participants_covered_by TO ck_expense_shares_covered_by;
                ALTER TABLE expense_shares RENAME CONSTRAINT fk_event_participants_events_event_id TO fk_expense_shares_expenses_expense_id;
                ALTER TABLE expense_shares RENAME CONSTRAINT fk_event_participants_memberships_covered_by_id TO fk_expense_shares_memberships_covered_by_id;
                ALTER TABLE expense_shares RENAME CONSTRAINT fk_event_participants_memberships_membership_id TO fk_expense_shares_memberships_membership_id;
                ALTER INDEX ix_event_participants_covered_by_id RENAME TO ix_expense_shares_covered_by_id;
                ALTER INDEX ix_event_participants_membership_id RENAME TO ix_expense_shares_membership_id;
                ALTER TABLE expense_shares RENAME CONSTRAINT pk_event_participants TO pk_expense_shares;
                """);
    }
}
