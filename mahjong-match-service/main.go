// Copyright (c) 2023-2025 AccelByte Inc. All Rights Reserved.
// This is licensed software from AccelByte Inc, for limitations
// and restrictions contact your company contract manager.

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/referrals"
	"io"
	"log"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/economy"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/match"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/progression"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/service"
	matchsession "github.com/gameswithout/mahjong/mahjong-match-service/pkg/session"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/social"
	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/storage"
	storefront "github.com/gameswithout/mahjong/mahjong-match-service/pkg/store"

	"github.com/go-openapi/loads"

	"github.com/gameswithout/mahjong/mahjong-match-service/pkg/common"

	"github.com/AccelByte/accelbyte-go-sdk/services-api/pkg/repository"

	"github.com/AccelByte/accelbyte-go-sdk/services-api/pkg/factory"
	"github.com/AccelByte/accelbyte-go-sdk/services-api/pkg/service/iam"
	sessionsdk "github.com/AccelByte/accelbyte-go-sdk/services-api/pkg/service/session"
	"github.com/grpc-ecosystem/go-grpc-middleware/v2/interceptors/logging"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"go.opentelemetry.io/contrib/instrumentation/google.golang.org/grpc/otelgrpc"
	"go.opentelemetry.io/contrib/propagators/b3"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/trace"
	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	"google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"

	pb "github.com/gameswithout/mahjong/mahjong-match-service/pkg/pb"

	sdkAuth "github.com/AccelByte/accelbyte-go-sdk/services-api/pkg/utils/auth"
	prometheusGrpc "github.com/grpc-ecosystem/go-grpc-prometheus"
	prometheusCollectors "github.com/prometheus/client_golang/prometheus/collectors"
)

const (
	metricsEndpoint     = "/metrics"
	metricsPort         = 8080
	grpcServerPort      = 6565
	grpcGatewayHTTPPort = 8000
)

var (
	serviceName = "extend-app-service-extension"
	logLevelStr = common.GetEnv("LOG_LEVEL", "info")
	basePath    string
)

func parseSlogLevel(levelStr string) slog.Level {
	switch strings.ToLower(levelStr) {
	case "debug":
		return slog.LevelDebug
	case "info":
		return slog.LevelInfo
	case "warn", "warning":
		return slog.LevelWarn
	case "error", "fatal", "panic":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func splitNonEmpty(value string) []string {
	parts := strings.Split(value, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		if item := strings.TrimSpace(part); item != "" {
			result = append(result, item)
		}
	}
	return result
}

func main() {
	basePath = common.GetBasePath()
	slogLevel := parseSlogLevel(logLevelStr)
	opts := &slog.HandlerOptions{
		Level: slogLevel,
	}
	handler := slog.NewJSONHandler(os.Stdout, opts)
	logger := slog.New(handler)
	slog.SetDefault(logger)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	authEnabled := strings.EqualFold(common.GetEnv("PLUGIN_GRPC_SERVER_AUTH_ENABLED", "true"), "true")
	testRoster := splitNonEmpty(common.GetEnv("MATCH_TEST_ROSTER", ""))
	if len(testRoster) != 0 && len(testRoster) != 4 {
		logger.Error("MATCH_TEST_ROSTER must contain exactly four comma-separated user IDs")
		os.Exit(1)
	}

	loggingOptions := []logging.Option{
		// Match payloads contain concealed hands and private claim choices.
		// Log call metadata only; never serialize request or response bodies.
		logging.WithLogOnEvents(logging.StartCall, logging.FinishCall),
		logging.WithFieldsFromContext(func(ctx context.Context) logging.Fields {
			if span := trace.SpanContextFromContext(ctx); span.IsSampled() {
				return logging.Fields{"traceID", span.TraceID().String()}
			}

			return nil
		}),
		logging.WithLevels(logging.DefaultClientCodeToLevel),
		logging.WithDurationField(logging.DurationToDurationField),
	}

	unaryServerInterceptors := []grpc.UnaryServerInterceptor{
		prometheusGrpc.UnaryServerInterceptor,
		logging.UnaryServerInterceptor(common.InterceptorLogger(logger), loggingOptions...),
	}
	streamServerInterceptors := []grpc.StreamServerInterceptor{
		prometheusGrpc.StreamServerInterceptor,
		logging.StreamServerInterceptor(common.InterceptorLogger(logger), loggingOptions...),
	}

	// Set Tracer Provider
	if val := common.GetEnv("OTEL_SERVICE_NAME", ""); val != "" {
		serviceName = "extend-app-se-" + strings.ToLower(val)
	}
	tracerProvider, err := common.NewTracerProvider(serviceName)
	if err != nil {
		logger.Error("failed to create tracer provider", "error", err)
		os.Exit(1)
	}
	otel.SetTracerProvider(tracerProvider)
	defer func(ctx context.Context) {
		if err := tracerProvider.Shutdown(ctx); err != nil {
			logger.Error("failed to shutdown tracer provider", "error", err)
			os.Exit(1)
		}
	}(ctx)

	// Set Text Map Propagator
	otel.SetTextMapPropagator(
		propagation.NewCompositeTextMapPropagator(
			b3.New(),
			propagation.TraceContext{},
			propagation.Baggage{},
		),
	)

	// Set tracing HTTP transport globally so all outgoing HTTP calls are traced
	http.DefaultTransport = common.NewTracingRoundTripper()

	// Preparing the IAM authorization
	var tokenRepo repository.TokenRepository = sdkAuth.DefaultTokenRepositoryImpl()
	sdkConfig := sdkAuth.DefaultConfigRepositoryImpl()
	sdkConfig.BaseUrl = agsAPIBaseURL(sdkConfig.BaseUrl)
	var configRepo repository.ConfigRepository = sdkConfig
	var refreshRepo repository.RefreshTokenRepository = &sdkAuth.RefreshTokenImpl{RefreshRate: 0.8, AutoRefresh: true}

	oauthService := iam.OAuth20Service{
		Client:                 factory.NewIamClient(configRepo),
		TokenRepository:        tokenRepo,
		RefreshTokenRepository: refreshRepo,
		ConfigRepository:       configRepo,
	}

	if authEnabled {
		refreshInterval := common.GetEnvInt("REFRESH_INTERVAL", 600)
		common.Validator = common.NewTokenValidator(oauthService, time.Duration(refreshInterval)*time.Second, true)
		err := common.Validator.Initialize(ctx)
		if err != nil {
			logger.Info(err.Error())
		}

		unaryServerInterceptor := common.NewUnaryAuthServerIntercept()
		serverServerInterceptor := common.NewStreamAuthServerIntercept()

		unaryServerInterceptors = append(unaryServerInterceptors, unaryServerInterceptor)
		streamServerInterceptors = append(streamServerInterceptors, serverServerInterceptor)
		logger.Info("added auth interceptors")
	}

	// Create gRPC Server
	s := grpc.NewServer(
		grpc.StatsHandler(otelgrpc.NewServerHandler()),
		grpc.ChainUnaryInterceptor(unaryServerInterceptors...),
		grpc.ChainStreamInterceptor(streamServerInterceptors...),
	)

	// Configure IAM authorization
	clientId := configRepo.GetClientId()
	clientSecret := configRepo.GetClientSecret()
	if authEnabled || len(testRoster) == 0 {
		err = oauthService.LoginClient(&clientId, &clientSecret)
		if err != nil {
			logger.Error("error unable to login using clientId and clientSecret", "error", err)
			os.Exit(1)
		}
	} else {
		logger.Warn("skipping AGS client login for fully local static-roster mode")
	}

	// Initialize PostgreSQL storage.
	sqlHost := common.GetEnv("SQLDB_HOST", "localhost:5432")
	sqlUsername := common.GetEnv("SQLDB_USERNAME", "postgres")
	sqlPassword := common.GetEnv("SQLDB_PASSWORD", "postgres")
	sqlDatabase := common.GetEnv("SQLDB_DATABASE_NAME", "mahjong_match")
	sqlCACertFile := common.GetEnv("SQLDB_CA_CERT_FILE_PATH", "")

	postgresConnectionString := postgresDSN(sqlHost, sqlUsername, sqlPassword, sqlDatabase, sqlCACertFile)

	postgresStorage, err := storage.NewPostgreSQLStorage(postgresConnectionString)
	if err != nil {
		logger.Error("failed to initialize PostgreSQL storage", "error", err)
		os.Exit(1)
	}
	defer func() {
		closeCtx, closeCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer closeCancel()
		if err := postgresStorage.Close(closeCtx); err != nil {
			logger.Error("error closing PostgreSQL connection", "error", err)
		}
	}()

	gameSessions := &sessionsdk.GameSessionService{
		Client:           factory.NewSessionClient(configRepo),
		ConfigRepository: configRepo,
		TokenRepository:  tokenRepo,
	}
	var rosterResolver matchsession.Resolver = matchsession.AGSResolver{GameSessions: gameSessions}
	if len(testRoster) > 0 {
		rosterResolver = matchsession.StaticResolver{Members: testRoster}
		logger.Warn("using static test roster; do not enable MATCH_TEST_ROSTER in production")
	}
	matchRuntime := match.NewRuntime(rosterResolver, postgresStorage, postgresStorage, time.Now)
	// §8.4 Full Rotation shares the same storage. Without this the runtime
	// refuses a session that asks for Full Rotation rather than silently
	// playing it as a single Quick Play hand.
	matchRuntime.SetRotations(postgresStorage)
	// §10.1 ranked gating. The client hides Full Rotation from guests; this is
	// the half that a client cannot bypass.
	matchRuntime.SetIdentities(&matchsession.AGSIdentityResolver{
		BaseURL: configRepo.GetJusticeBaseUrl(),
	})
	testUserID := strings.TrimSpace(common.GetEnv("MATCH_TEST_USER_ID", ""))
	if testUserID != "" {
		if authEnabled {
			logger.Error("MATCH_TEST_USER_ID requires PLUGIN_GRPC_SERVER_AUTH_ENABLED=false")
			os.Exit(1)
		}
		logger.Warn("using static test user identity; do not enable MATCH_TEST_USER_ID in production")
	}
	matchService := service.NewMatchService(common.GetEnv("AB_NAMESPACE", ""), matchRuntime, testUserID)
	matchService.SetProfiles(postgresStorage)
	var walletMirror economy.WalletMirror
	walletMirrorEnabled := strings.EqualFold(
		common.GetEnv("JADE_WALLET_MIRROR_ENABLED", "true"),
		"true",
	)
	if walletMirrorEnabled {
		walletMirror = economy.NewAGSWalletMirror(
			common.GetEnv("AB_NAMESPACE", ""),
			common.GetEnv("JADE_CURRENCY_CODE", economy.CurrencyCode),
			factory.NewPlatformClient(configRepo),
			configRepo,
			tokenRepo,
		)
	} else {
		logger.Warn("AGS Jade wallet mirroring is disabled")
	}
	jadeEconomy := economy.NewCoordinator(postgresStorage, walletMirror)
	matchService.SetEconomy(jadeEconomy)
	progressionCoordinator := progression.NewCoordinator(postgresStorage)
	// §12.3 achievement statistics. Shares the wallet mirror's enable/disable
	// shape so a namespace without the Statistics permission can run the
	// service with the projection off rather than erroring every hand.
	if strings.EqualFold(common.GetEnv("ACHIEVEMENT_STATS_ENABLED", "true"), "true") {
		progressionCoordinator.SetStatsMirror(
			progression.NewAGSStatsMirror(
				common.GetEnv("AB_NAMESPACE", ""),
				factory.NewSocialClient(configRepo),
				configRepo,
				tokenRepo,
			),
			func(err error) {
				logger.Warn("AGS achievement statistics projection failed", "error", err)
			},
		)
		// §12.3 achievement XP. AGS decides unlocks from the statistics above;
		// this reads the result back and pays the XP, because AGS cannot award
		// XP that lives in our own database.
		progressionCoordinator.SetAchievementReader(
			progression.NewAGSAchievementReader(
				common.GetEnv("AB_NAMESPACE", ""),
				factory.NewAchievementClient(configRepo),
				configRepo,
				tokenRepo,
			),
		)
	} else {
		logger.Warn("AGS achievement statistics projection is disabled")
	}
	matchService.SetProgression(progressionCoordinator)
	pb.RegisterServiceServer(s, matchService)

	if walletMirror != nil {
		go func() {
			ticker := time.NewTicker(5 * time.Second)
			defer ticker.Stop()
			for {
				err := jadeEconomy.SyncWallets(ctx, 20)
				if err != nil {
					logger.Warn("Jade wallet reconciliation failed", "error", err)
				}
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
			}
		}()
	}

	// Enable gRPC Reflection
	reflection.Register(s)

	// Enable gRPC Health Check
	grpc_health_v1.RegisterHealthServer(s, health.NewServer())

	// Create a new HTTP server for the gRPC-Gateway
	grpcGateway, err := common.NewGateway(ctx, fmt.Sprintf("localhost:%d", grpcServerPort), basePath)
	if err != nil {
		logger.Error("failed to create gRPC-Gateway", "error", err)
		os.Exit(1)
	}

	// Start the gRPC-Gateway HTTP server
	go func() {
		swaggerDir := "gateway/apidocs" // Path to swagger directory
		storeConfig := storefront.Config{
			ProjectID:      common.GetEnvInt("XSOLLA_PROJECT_ID", 0),
			MerchantID:     common.GetEnvInt("XSOLLA_MERCHANT_ID", 0),
			APIKey:         common.GetEnv("XSOLLA_API_KEY", ""),
			WebhookSecret:  common.GetEnv("XSOLLA_WEBHOOK_SECRET", ""),
			SKU:            common.GetEnv("XSOLLA_FOUNDER_PACK_SKU", storefront.FounderPackSKU),
			Sandbox:        strings.EqualFold(common.GetEnv("XSOLLA_SANDBOX", "true"), "true"),
			FulfillSandbox: strings.EqualFold(common.GetEnv("XSOLLA_FULFILL_SANDBOX", "false"), "true"),
			ReturnURL:      common.GetEnv("XSOLLA_RETURN_URL", ""),
		}
		storeHandler := &storefront.Handler{Config: storeConfig, Repo: postgresStorage}
		storeHandler.Client = storefront.XsollaClient{Config: storeConfig}
		storeHandler.Authenticate = func(r *http.Request) (string, error) {
			if testUserID != "" {
				return testUserID, nil
			}
			principal, err := common.AuthenticateHTTPRequest(r, common.GetEnv("AB_NAMESPACE", ""))
			return principal.UserID, err
		}
		sessionProxy := newAGSSessionProxy(
			basePath,
			configRepo.GetJusticeBaseUrl(),
			http.DefaultClient,
		)
		sessionProxy.namespace = common.GetEnv("AB_NAMESPACE", "")
		sessionProxy.displayName = social.DisplayNameHandler{
			Authenticate: storeHandler.Authenticate,
			Save: func(ctx context.Context, user, name string) error {
				return postgresStorage.SaveDisplayName(ctx, sessionProxy.namespace, user, name)
			},
		}
		sessionProxy.friendNames = func(ctx context.Context, ids []string) (map[string]string, error) {
			return postgresStorage.FriendDisplayNames(ctx, sessionProxy.namespace, ids)
		}
		directory := &social.Directory{
			AGSBaseURL: configRepo.GetJusticeBaseUrl(), Namespace: common.GetEnv("AB_NAMESPACE", ""),
			ProjectID:    common.GetEnv("XSOLLA_LOGIN_PROJECT_ID", ""),
			ClientID:     common.GetEnv("XSOLLA_LOGIN_SERVER_CLIENT_ID", ""),
			ClientSecret: common.GetEnv("XSOLLA_LOGIN_SERVER_CLIENT_SECRET", ""),
		}
		sessionProxy.emailLookup = &social.LookupHandler{
			Authenticate: storeHandler.Authenticate, IsGuest: directory.IsGuest, Lookup: directory.Lookup,
		}

		referralHandler := referrals.Handler{Namespace: common.GetEnv("AB_NAMESPACE", ""), Repo: postgresStorage, Authenticate: storeHandler.Authenticate, AddFriend: referrals.BulkAddFriend(configRepo.GetJusticeBaseUrl(), common.GetEnv("AB_NAMESPACE", ""), nil), Profile: func(r *http.Request) (referrals.Profile, error) {
			identity, err := directory.ReferralIdentity(r.Context(), strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
			if err == social.ErrDirectoryConfiguration {
				err = referrals.ErrIdentityConfiguration
			}
			return referrals.Profile{UserID: identity.UserID, Email: identity.Email, Verified: identity.Verified, CreatedAt: identity.CreatedAt}, err
		}}
		commerceHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.Contains(r.URL.Path, "/referrals/") {
				referralHandler.ServeHTTP(w, r)
				return
			}
			storeHandler.ServeHTTP(w, r)
		})
		grpcGatewayHTTPServer := newGRPCGatewayHTTPServer(
			fmt.Sprintf(":%d", grpcGatewayHTTPPort),
			grpcGateway,
			commerceHandler,
			sessionProxy,
			logger,
			swaggerDir,
		)
		logger.Info("starting gRPC-Gateway HTTP server", "port", grpcGatewayHTTPPort)
		if err := grpcGatewayHTTPServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("failed to run gRPC-Gateway HTTP server", "error", err)
			os.Exit(1)
		}
	}()

	prometheusGrpc.Register(s)

	// Register Prometheus Metrics
	prometheusRegistry := prometheus.NewRegistry()
	prometheusRegistry.MustRegister(
		prometheusCollectors.NewGoCollector(),
		prometheusCollectors.NewProcessCollector(prometheusCollectors.ProcessCollectorOpts{}),
		prometheusGrpc.DefaultServerMetrics,
	)

	go func() {
		http.Handle(metricsEndpoint, promhttp.HandlerFor(prometheusRegistry, promhttp.HandlerOpts{}))
		if err := http.ListenAndServe(fmt.Sprintf(":%d", metricsPort), nil); err != nil {
			logger.Error("failed to start metrics server", "error", err)
			os.Exit(1)
		}
	}()
	logger.Info("serving prometheus metrics", "port", metricsPort, "endpoint", metricsEndpoint)

	// Start gRPC Server
	lis, err := net.Listen("tcp", fmt.Sprintf(":%d", grpcServerPort))
	if err != nil {
		logger.Error("failed to listen to tcp", "port", grpcServerPort, "error", err)
		os.Exit(1)
	}
	go func() {
		if err = s.Serve(lis); err != nil {
			logger.Error("failed to run gRPC server", "error", err)
			os.Exit(1)
		}
	}()

	logger.Info("app server started", "service", serviceName)

	ctx, stop := signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
	logger.Info("signal received")
}

func postgresDSN(host, username, password, database, caCertFile string) string {
	connectionURL := &url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(username, password),
		Host:   host,
		Path:   "/" + database,
	}
	if caCertFile != "" {
		query := connectionURL.Query()
		query.Set("sslmode", "verify-full")
		query.Set("sslrootcert", caCertFile)
		connectionURL.RawQuery = query.Encode()
	}
	return connectionURL.String()
}

func newGRPCGatewayHTTPServer(
	addr string,
	handler http.Handler,
	storeHandler http.Handler,
	sessionProxy *agsSessionProxy,
	logger *slog.Logger,
	swaggerDir string,
) *http.Server {
	// Create a new ServeMux
	mux := http.NewServeMux()

	// Add the gRPC-Gateway handler
	mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if sessionProxy != nil && sessionProxy.matches(r.URL.Path) {
			sessionProxy.ServeHTTP(w, r)
			return
		}
		if strings.HasSuffix(r.URL.Path, "/webhooks/xsolla") || strings.Contains(r.URL.Path, "/store/founder-pack") || strings.Contains(r.URL.Path, "/referrals/") {
			storeHandler.ServeHTTP(w, r)
			return
		}
		handler.ServeHTTP(w, r)
	}))

	// Serve Swagger UI and JSON
	serveSwaggerUI(mux)
	serveSwaggerJSON(mux, swaggerDir)

	// Add logging middleware
	loggedMux := loggingMiddleware(logger, mux)

	// The REST surface is a bearer-token-authenticated API (no cookies), so
	// a wildcard origin is safe here: the Authorization header is the
	// security boundary, not same-origin. Without this, every browser
	// caller (the game client) is blocked by the CORS preflight before the
	// request ever reaches the gRPC-gateway handler.
	corsHandler := corsMiddleware(loggedMux)

	// Conditional GET sits inside compression so it hashes the response the
	// handler produced rather than whatever encoding it leaves in, and so an
	// unchanged seat view is recognised before anything is spent compressing
	// a body that is about to be dropped.
	conditionalHandler := common.ConditionalGetMiddleware(corsHandler)

	// Compression wraps CORS rather than the reverse: preflight replies have no
	// body to compress, and the CORS headers still have to reach the browser on
	// a compressed response.
	compressedHandler := common.CompressionMiddleware(conditionalHandler)

	return &http.Server{
		Addr:    addr,
		Handler: compressedHandler,
		// A seat view is polled continuously over cellular links, where a
		// half-open connection is routine. Without a header timeout those
		// sockets accumulate; the read and write timeouts are generous enough
		// that a slow mobile client is never cut off mid-request.
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		// Longer than the client's 4s poll interval so a mobile client reuses
		// its established TLS connection between polls instead of paying a new
		// handshake each time.
		IdleTimeout: 120 * time.Second,
		ErrorLog:    log.New(os.Stderr, "httpSrv: ", log.LstdFlags), // Configure the logger for the HTTP server
	}
}

// Extend may inject its own routing hostname as AB_BASE_URL. AGS APIs use the
// namespace API hostname; the extra .ext label is outside its TLS certificate.
func agsAPIBaseURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Port() != "" {
		return raw
	}
	const suffix = ".ext.gamingservices.xsolla.com"
	if strings.HasSuffix(parsed.Hostname(), suffix) {
		namespace := strings.TrimSuffix(parsed.Hostname(), suffix)
		if namespace != "" && !strings.Contains(namespace, ".") {
			parsed.Scheme = "https"
			parsed.Host = namespace + ".gamingservices.xsolla.com"
			return parsed.String()
		}
	}
	return raw
}

// agsSessionProxy relays browser Session, Cloud Save, and matchmaking requests.
// Their AGS edges reject browser preflights. Only player-facing routes are
// allowed; the relay forwards the caller's bearer token, never service credentials.
type agsSessionProxy struct {
	emailLookup http.Handler
	displayName http.Handler
	friendNames func(context.Context, []string) (map[string]string, error)
	namespace   string

	prefix  string
	baseURL string
	client  *http.Client
}

func newAGSSessionProxy(basePath, baseURL string, client *http.Client) *agsSessionProxy {
	prefix := strings.TrimSuffix(basePath, "/") + "/ags/"
	return &agsSessionProxy{
		prefix:  prefix,
		baseURL: strings.TrimSuffix(baseURL, "/"),
		client:  client,
	}
}

func (p *agsSessionProxy) matches(path string) bool {
	if p == nil {
		return false
	}
	if strings.HasPrefix(path, p.prefix+"cloudsave/") {
		parts := strings.Split(strings.TrimPrefix(path, p.prefix), "/")
		return len(parts) == 8 && parts[0] == "cloudsave" && parts[1] == "v1" &&
			parts[2] == "namespaces" && parts[3] != "" && (p.namespace == "" || parts[3] == p.namespace) &&
			parts[4] == "users" && parts[5] != "" && parts[6] == "records" &&
			(parts[7] == "mahjong-player-settings" || strings.HasPrefix(parts[7], "mahjong-feedback-"))
	}
	if path == p.prefix+"friends/find" || path == p.prefix+"friends/profile" {
		return true
	}
	if strings.HasPrefix(path, p.prefix+"friends/namespaces/") || strings.HasPrefix(path, p.prefix+"lobby/v1/public/presence/namespaces/") {
		parts := strings.Split(strings.TrimPrefix(path, p.prefix), "/")
		if parts[0] == "friends" {
			if len(parts) < 4 || parts[1] != "namespaces" || parts[2] == "" || parts[3] != "me" {
				return false
			}
			switch len(parts) {
			case 4:
				return true
			case 5:
				return parts[4] == "incoming" || parts[4] == "outgoing" || parts[4] == "request" || parts[4] == "unfriend"
			case 6:
				return parts[4] == "request" && (parts[5] == "accept" || parts[5] == "reject" || parts[5] == "cancel")
			default:
				return false
			}
		}
		return len(parts) == 8 && parts[0] == "lobby" && parts[1] == "v1" && parts[2] == "public" && parts[3] == "presence" && parts[4] == "namespaces" && parts[5] != "" && parts[6] == "users" && parts[7] == "presence"
	}
	if strings.HasPrefix(path, p.prefix+"session/v1/public/") {
		return true
	}
	parts := strings.Split(strings.TrimPrefix(path, p.prefix), "/")
	return strings.HasPrefix(path, p.prefix) && (len(parts) == 5 || len(parts) == 6) && parts[0] == "match2" && parts[1] == "v1" && parts[2] == "namespaces" && parts[3] != "" && parts[4] == "match-tickets"
}

func (p *agsSessionProxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if p == nil || p.client == nil || p.baseURL == "" || !p.matches(r.URL.Path) {
		http.NotFound(w, r)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodPost && r.Method != http.MethodDelete &&
		!(r.Method == http.MethodPut && strings.HasPrefix(r.URL.Path, p.prefix+"cloudsave/")) {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if r.URL.Path == p.prefix+"friends/profile" {
		if p.displayName == nil {
			http.Error(w, "profile unavailable", 503)
			return
		}
		p.displayName.ServeHTTP(w, r)
		return
	}
	if r.URL.Path == p.prefix+"friends/find" {
		if p.emailLookup == nil {
			http.Error(w, "Friend lookup unavailable", 503)
			return
		}
		p.emailLookup.ServeHTTP(w, r)
		return
	}
	suffix := strings.TrimPrefix(r.URL.Path, p.prefix)
	target := p.baseURL + "/" + suffix
	if r.URL.RawQuery != "" {
		target += "?" + r.URL.RawQuery
	}
	body := http.MaxBytesReader(w, r.Body, 1<<20)
	request, err := http.NewRequestWithContext(r.Context(), r.Method, target, body)
	if err != nil {
		http.Error(w, "invalid Session request", http.StatusBadRequest)
		return
	}
	for _, name := range []string{"Authorization", "Content-Type", "Accept"} {
		if value := r.Header.Get(name); value != "" {
			request.Header.Set(name, value)
		}
	}

	response, err := p.client.Do(request)
	if err != nil {
		http.Error(w, "AGS Session upstream unavailable", http.StatusBadGateway)
		return
	}
	defer response.Body.Close()
	if value := response.Header.Get("Content-Type"); value != "" {
		w.Header().Set("Content-Type", value)
	}
	// Enrich only successful authenticated graph reads in this namespace.
	// Profile lookup failure must never hide friendships or break mutations.
	if p.friendNames != nil && r.Method == http.MethodGet && response.StatusCode == 200 &&
		strings.HasPrefix(suffix, "friends/namespaces/"+p.namespace+"/me") {
		data, err := io.ReadAll(io.LimitReader(response.Body, 4<<20))
		if err != nil {
			http.Error(w, "invalid friends response", 502)
			return
		}
		var body map[string]interface{}
		if json.Unmarshal(data, &body) == nil {
			if ids := social.FriendIDs(body); len(ids) > 0 && len(ids) <= 1000 {
				if names, err := p.friendNames(r.Context(), ids); err == nil {
					body["displayNames"] = names
					if enriched, err := json.Marshal(body); err == nil {
						data = enriched
					}
				}
			}
		}
		w.WriteHeader(response.StatusCode)
		_, _ = w.Write(data)
		return
	}
	w.WriteHeader(response.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(response.Body, 4<<20))
}

// corsMiddleware answers CORS preflight (OPTIONS) requests directly — the
// gRPC-gateway handler has no OPTIONS route and would otherwise reject them
// with 501 — and adds the Access-Control-Allow-Origin header to every
// response so browser callers accept it.
func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		// If-None-Match has to be permitted explicitly or the preflight rejects
		// it and the browser blocks the poll outright. It adds no round trip of
		// its own: Authorization already makes every one of these requests
		// preflighted, and the result is cached for Max-Age.
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, If-None-Match")
		// ETag is not a CORS-safelisted response header, so without this the
		// browser hides it from the client even though it is on the wire — the
		// tag reads as null, no If-None-Match is ever sent, and conditional GET
		// silently does nothing. Non-browser callers never notice, which is why
		// curl reported the feature working while the only real client could
		// not use it.
		w.Header().Set("Access-Control-Expose-Headers", "ETag")
		w.Header().Set("Access-Control-Max-Age", "600")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// loggingMiddleware is a middleware that logs HTTP requests
func loggingMiddleware(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		duration := time.Since(start)
		logger.Info("HTTP request",
			"method", r.Method,
			"path", r.URL.Path,
			"duration", duration,
		)
	})
}

func serveSwaggerUI(mux *http.ServeMux) {
	swaggerUIDir := "third_party/swagger-ui"
	fileServer := http.FileServer(http.Dir(swaggerUIDir))
	swaggerUiPath := fmt.Sprintf("%s/apidocs/", basePath)
	mux.Handle(swaggerUiPath, http.StripPrefix(swaggerUiPath, fileServer))
}

func serveSwaggerJSON(mux *http.ServeMux, swaggerDir string) {
	fileHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		matchingFiles, err := filepath.Glob(filepath.Join(swaggerDir, "*.swagger.json"))
		if err != nil || len(matchingFiles) == 0 {
			http.Error(w, "Error finding Swagger JSON file", http.StatusInternalServerError)

			return
		}

		firstMatchingFile := matchingFiles[0]
		swagger, err := loads.Spec(firstMatchingFile)
		if err != nil {
			http.Error(w, "Error parsing Swagger JSON file", http.StatusInternalServerError)

			return
		}

		// Update the base path
		swagger.Spec().BasePath = basePath

		updatedSwagger, err := swagger.Spec().MarshalJSON()
		if err != nil {
			http.Error(w, "Error serializing updated Swagger JSON", http.StatusInternalServerError)

			return
		}
		var prettySwagger bytes.Buffer
		err = json.Indent(&prettySwagger, updatedSwagger, "", "  ")
		if err != nil {
			http.Error(w, "Error formatting updated Swagger JSON", http.StatusInternalServerError)

			return
		}

		_, err = w.Write(prettySwagger.Bytes())
		if err != nil {
			http.Error(w, "Error writing Swagger JSON response", http.StatusInternalServerError)

			return
		}
	})
	apidocsPath := fmt.Sprintf("%s/apidocs/api.json", basePath)
	mux.Handle(apidocsPath, fileHandler)
}
