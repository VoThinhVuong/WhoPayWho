using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WhoPayWho.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class UuidsAndEmail : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                -- Preserve the old ordering used for rounding and settlement tie breaks.
                CREATE FUNCTION pg_temp.legacy_id(kind integer, value integer) RETURNS uuid
                LANGUAGE sql IMMUTABLE STRICT AS $$
                    SELECT ('00000000-0000-8000-800' || kind || '-' || lpad(to_hex(value),12,'0'))::uuid
                $$;

                CREATE FUNCTION pg_temp.convert_snapshot(doc jsonb, field text) RETURNS jsonb
                LANGUAGE plpgsql AS $$
                BEGIN
                    CASE jsonb_typeof(doc)
                    WHEN 'object' THEN
                        RETURN coalesce((SELECT jsonb_object_agg(key, pg_temp.convert_snapshot(value,
                            CASE WHEN key = 'id' AND doc ? 'title' THEN 'eventId'
                                 WHEN key = 'id' AND doc ? 'name' THEN 'memberId'
                                 WHEN key = 'id' AND doc ? 'legs' THEN 'evidenceId'
                                 WHEN key = 'id' THEN 'obligationId' ELSE key END))
                            FROM jsonb_each(doc)), '{}');
                    WHEN 'array' THEN
                        RETURN coalesce((SELECT jsonb_agg(pg_temp.convert_snapshot(value, field) ORDER BY ord)
                            FROM jsonb_array_elements(doc) WITH ORDINALITY AS a(value, ord)), '[]');
                    WHEN 'number' THEN
                        IF field IN ('obligationId', 'transferId', 'evidenceId') THEN
                            RETURN to_jsonb((lpad(to_hex(doc::integer),8,'0') || '-0000-8000-8000-' ||
                                CASE field WHEN 'obligationId' THEN '000000000001' WHEN 'transferId' THEN '000000000002'
                                ELSE '000000000003' END)::uuid);
                        END IF;
                        IF field IN ('memberId','fromId','toId','coveredBy','eventId','includedEventIds','repaymentId') THEN
                            RETURN to_jsonb(pg_temp.legacy_id(CASE WHEN field IN ('eventId','includedEventIds') THEN 2
                                WHEN field = 'repaymentId' THEN 4 ELSE 3 END, doc::integer));
                        END IF;
                    ELSE NULL;
                    END CASE;
                    RETURN doc;
                END $$;
                UPDATE groups SET latest_settlement = pg_temp.convert_snapshot(latest_settlement, '')
                WHERE latest_settlement IS NOT NULL;

                CREATE TEMP TABLE old_keys ON COMMIT DROP AS
                SELECT conrelid::regclass AS rel, conname, pg_get_constraintdef(oid) AS definition
                FROM pg_constraint WHERE contype = 'f' AND conrelid IN ('event_items'::regclass, 'event_participants'::regclass, 'event_payments'::regclass, 'events'::regclass, 'external_logins'::regclass, 'groups'::regclass, 'guest_sessions'::regclass, 'membership_claims'::regclass, 'memberships'::regclass, 'settlements'::regclass, 'users'::regclass);
                DO $$ DECLARE k record;
                BEGIN
                    FOR k IN SELECT * FROM old_keys LOOP
                        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', k.rel, k.conname);
                    END LOOP;
                END $$;
                ALTER TABLE event_items ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE event_items
                    ALTER COLUMN membership_id TYPE uuid USING pg_temp.legacy_id(3, membership_id),
                    ALTER COLUMN event_id TYPE uuid USING pg_temp.legacy_id(2, event_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(9, id);
                ALTER TABLE event_participants
                    ALTER COLUMN covered_by_id TYPE uuid USING pg_temp.legacy_id(3, covered_by_id),
                    ALTER COLUMN membership_id TYPE uuid USING pg_temp.legacy_id(3, membership_id),
                    ALTER COLUMN event_id TYPE uuid USING pg_temp.legacy_id(2, event_id);
                ALTER TABLE event_payments
                    ALTER COLUMN membership_id TYPE uuid USING pg_temp.legacy_id(3, membership_id),
                    ALTER COLUMN event_id TYPE uuid USING pg_temp.legacy_id(2, event_id);
                ALTER TABLE events ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE events
                    ALTER COLUMN group_id TYPE uuid USING pg_temp.legacy_id(5, group_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(2, id);
                ALTER TABLE external_logins ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE external_logins
                    ALTER COLUMN user_id TYPE uuid USING pg_temp.legacy_id(1, user_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(6, id);
                ALTER TABLE groups ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE groups
                    ALTER COLUMN creator_user_id TYPE uuid USING pg_temp.legacy_id(1, creator_user_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(5, id);
                ALTER TABLE guest_sessions ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE guest_sessions
                    ALTER COLUMN user_id TYPE uuid USING pg_temp.legacy_id(1, user_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(7, id);
                ALTER TABLE membership_claims ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE membership_claims
                    ALTER COLUMN membership_id TYPE uuid USING pg_temp.legacy_id(3, membership_id),
                    ALTER COLUMN issued_by_user_id TYPE uuid USING pg_temp.legacy_id(1, issued_by_user_id),
                    ALTER COLUMN expected_user_id TYPE uuid USING pg_temp.legacy_id(1, expected_user_id),
                    ALTER COLUMN consumed_by_user_id TYPE uuid USING pg_temp.legacy_id(1, consumed_by_user_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(8, id);
                ALTER TABLE memberships ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE memberships
                    ALTER COLUMN user_id TYPE uuid USING pg_temp.legacy_id(1, user_id),
                    ALTER COLUMN group_id TYPE uuid USING pg_temp.legacy_id(5, group_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(3, id);
                ALTER TABLE settlements ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE settlements
                    ALTER COLUMN to_membership_id TYPE uuid USING pg_temp.legacy_id(3, to_membership_id),
                    ALTER COLUMN group_id TYPE uuid USING pg_temp.legacy_id(5, group_id),
                    ALTER COLUMN from_membership_id TYPE uuid USING pg_temp.legacy_id(3, from_membership_id),
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(4, id);
                ALTER TABLE users ALTER COLUMN id DROP IDENTITY IF EXISTS;
                ALTER TABLE users
                    ALTER COLUMN id TYPE uuid USING pg_temp.legacy_id(1, id);
                DO $$ DECLARE k record;
                BEGIN
                    FOR k IN SELECT * FROM old_keys LOOP
                        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', k.rel, k.conname, k.definition);
                    END LOOP;
                END $$;
                ALTER TABLE users ADD COLUMN email text, ADD COLUMN security_stamp uuid NOT NULL DEFAULT gen_random_uuid();
                ALTER TABLE users ALTER COLUMN security_stamp DROP DEFAULT;
                """);

            migrationBuilder.CreateTable(
                name: "email_code",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    digest = table.Column<string>(type: "text", nullable: false),
                    email = table.Column<string>(type: "text", nullable: false),
                    reset_stamp = table.Column<Guid>(type: "uuid", nullable: true),
                    expires_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_email_code", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "ix_users_email",
                table: "users",
                column: "email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_email_code_digest",
                table: "email_code",
                column: "digest",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Restore the pre-UUID backup to roll back this migration.");
    }
}
