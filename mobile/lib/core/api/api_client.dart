import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../errors/app_exception.dart';
import '../storage/secure_storage.dart';
import 'api_config.dart';
import 'auth_interceptor.dart';
import 'retry_interceptor.dart';

part 'api_client.g.dart';

/// Point d'entrée réseau unique de l'application (plan §7.1/§7.2).
///
/// Enveloppe [Dio] : les repositories appellent [get]/[post]/[patch]/[delete]
/// et reçoivent soit une [Response], soit une [AppException] — jamais une
/// [DioException] brute. L'injection du jeton, le rafraîchissement sur 401
/// et les ré-essais réseau sont gérés en amont par les intercepteurs.
class ApiClient {
  ApiClient({required SecureStorage storage, required void Function() onSessionExpired}) {
    _dio = Dio(
      BaseOptions(
        baseUrl: ApiConfig.baseUrl,
        connectTimeout: ApiConfig.connectTimeout,
        receiveTimeout: ApiConfig.receiveTimeout,
        sendTimeout: ApiConfig.sendTimeout,
      ),
    );
    _dio.interceptors.addAll([
      AuthInterceptor(storage: storage, refreshDioBuilder: () => _dio, onSessionExpired: onSessionExpired),
      RetryInterceptor(dio: _dio),
      if (kDebugMode) _debugLogInterceptor,
    ]);
  }

  late final Dio _dio;

  Dio get raw => _dio;

  Interceptor get _debugLogInterceptor => InterceptorsWrapper(
    onRequest: (options, handler) {
      debugPrint('→ ${options.method} ${options.path}');
      handler.next(options);
    },
    onResponse: (response, handler) {
      debugPrint('← ${response.statusCode} ${response.requestOptions.path}');
      handler.next(response);
    },
    onError: (err, handler) {
      debugPrint('✗ ${err.requestOptions.path} — ${err.type} (${err.response?.statusCode})');
      handler.next(err);
    },
  );

  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    bool skipAuth = false,
  }) => _run(() => _dio.get<T>(path, queryParameters: queryParameters, options: _options(skipAuth)));

  Future<Response<T>> post<T>(String path, {Object? data, bool skipAuth = false}) =>
      _run(() => _dio.post<T>(path, data: data, options: _options(skipAuth)));

  Future<Response<T>> patch<T>(String path, {Object? data, bool skipAuth = false}) =>
      _run(() => _dio.patch<T>(path, data: data, options: _options(skipAuth)));

  Future<Response<T>> delete<T>(String path, {Object? data, bool skipAuth = false}) =>
      _run(() => _dio.delete<T>(path, data: data, options: _options(skipAuth)));

  Options _options(bool skipAuth) => Options(extra: {if (skipAuth) 'skipAuth': true});

  Future<Response<T>> _run<T>(Future<Response<T>> Function() call) async {
    try {
      return await call();
    } on DioException catch (error) {
      throw AppException.fromDioException(error);
    }
  }
}

@Riverpod(keepAlive: true)
ApiClient apiClient(Ref ref) {
  final storage = ref.watch(secureStorageProvider);
  return ApiClient(storage: storage, onSessionExpired: () {});
}
