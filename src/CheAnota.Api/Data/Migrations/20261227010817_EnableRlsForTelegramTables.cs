using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CheAnota.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class EnableRlsForTelegramTables : Migration
    {
        /// <inheritdoc />
		protected override void Up(MigrationBuilder migrationBuilder)
		{
			migrationBuilder.Sql("""
				DO $$
				DECLARE
					tbl text;
					tables text[] := ARRAY[
						'UserNotificationChannels',
						'TelegramLinkTokens'
					];
				BEGIN
					FOREACH tbl IN ARRAY tables LOOP
						EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
						EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
					END LOOP;
				END $$;
				""");
		}

		protected override void Down(MigrationBuilder migrationBuilder)
		{
			migrationBuilder.Sql("""
				DO $$
				DECLARE
					tbl text;
					tables text[] := ARRAY[
						'UserNotificationChannels',
						'TelegramLinkTokens'
					];
				BEGIN
					FOREACH tbl IN ARRAY tables LOOP
						EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY;', tbl);
					END LOOP;
				END $$;
				""");
		}
    }
}
