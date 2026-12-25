using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WhoPayWho.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AllowDuplicateGroupNames : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_groups_name",
                table: "groups");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_groups_name",
                table: "groups",
                column: "name",
                unique: true);
        }
    }
}
