using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WhoPayWho.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SettlementSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "first_financial_use_at",
                table: "memberships",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "calculation_version",
                table: "groups",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<string>(
                name: "currency",
                table: "groups",
                type: "text",
                nullable: false,
                defaultValue: "VND");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "currency_locked_at",
                table: "groups",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "latest_settlement",
                table: "groups",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "requires_reconciliation",
                table: "groups",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "settled_at",
                table: "groups",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "is_accounted_for",
                table: "events",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // VND is only a storage default while pending. Never publish an unverified balance.
            migrationBuilder.Sql("""
                UPDATE groups g SET requires_reconciliation = true, currency_locked_at = now()
                WHERE EXISTS (SELECT FROM events e WHERE e.group_id = g.id)
                   OR EXISTS (SELECT FROM settlements s WHERE s.group_id = g.id);

                UPDATE memberships SET first_financial_use_at = now() WHERE id IN (
                    SELECT membership_id FROM event_payments
                    UNION SELECT membership_id FROM event_participants
                    UNION SELECT covered_by_id FROM event_participants
                    UNION SELECT membership_id FROM event_items
                    UNION SELECT from_membership_id FROM settlements
                    UNION SELECT to_membership_id FROM settlements
                );
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "first_financial_use_at",
                table: "memberships");

            migrationBuilder.DropColumn(
                name: "calculation_version",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "currency",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "currency_locked_at",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "latest_settlement",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "requires_reconciliation",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "settled_at",
                table: "groups");

            migrationBuilder.DropColumn(
                name: "is_accounted_for",
                table: "events");
        }
    }
}
