FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/WhoPayWho.Api/WhoPayWho.Api.csproj src/WhoPayWho.Api/
COPY src/WhoPayWho.Core/WhoPayWho.Core.csproj src/WhoPayWho.Core/
RUN dotnet restore src/WhoPayWho.Api
COPY src/WhoPayWho.Api/ src/WhoPayWho.Api/
COPY src/WhoPayWho.Core/ src/WhoPayWho.Core/
RUN dotnet publish src/WhoPayWho.Api -c Release --no-restore -o /out -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out/ .
RUN mkdir -p /home/app/.aspnet/DataProtection-Keys && chown "$APP_UID" /home/app/.aspnet/DataProtection-Keys
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "WhoPayWho.Api.dll"]
