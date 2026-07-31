import 'package:dio/dio.dart';
import '../storage/secure_storage.dart';

/// Injecte le jeton d'accès et gère le rafraîchissement sur 401.
///
/// Un seul rafraîchissement est en vol à la fois : les requêtes qui
/// échouent pendant qu'un rafraîchissement est déjà en cours attendent ce
/// même [Future] au lieu d'en déclencher un second (évite la tempête de
/// rafraîchissements concurrents et la double rotation du refresh token —
/// plan §7.2).
class AuthInterceptor extends Interceptor {
  AuthInterceptor({
    required this.storage,
    required Dio Function() refreshDioBuilder,
    required this.onSessionExpired,
  }) : _refreshDioBuilder = refreshDioBuilder;

  final SecureStorage storage;
  final Dio Function() _refreshDioBuilder;
  final void Function() onSessionExpired;

  Future<String?>? _refreshInFlight;

  @override
  Future<void> onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    if (!options.extra.containsKey('skipAuth')) {
      final token = await storage.readAccessToken();
      if (token != null) {
        options.headers['Authorization'] = 'Bearer $token';
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    final isAuthEndpoint = err.requestOptions.path.contains('/auth/refresh');
    if (err.response?.statusCode != 401 || isAuthEndpoint || err.requestOptions.extra['retriedAfter401'] == true) {
      handler.next(err);
      return;
    }

    final newAccessToken = await _refreshAccessToken();
    if (newAccessToken == null) {
      onSessionExpired();
      handler.next(err);
      return;
    }

    final retryOptions = err.requestOptions;
    retryOptions.headers['Authorization'] = 'Bearer $newAccessToken';
    retryOptions.extra['retriedAfter401'] = true;
    try {
      final response = await _refreshDioBuilder().fetch(retryOptions);
      handler.resolve(response);
    } on DioException catch (retryError) {
      handler.next(retryError);
    }
  }

  Future<String?> _refreshAccessToken() {
    return _refreshInFlight ??= _doRefresh().whenComplete(() {
      _refreshInFlight = null;
    });
  }

  Future<String?> _doRefresh() async {
    final refreshToken = await storage.readRefreshToken();
    if (refreshToken == null) return null;

    try {
      final dio = _refreshDioBuilder();
      final response = await dio.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {'refreshToken': refreshToken},
        options: Options(extra: {'skipAuth': true}),
      );
      final data = response.data!;
      final tokens = AuthTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      await storage.saveTokens(tokens);
      return tokens.accessToken;
    } on DioException {
      await storage.clear();
      return null;
    }
  }
}
