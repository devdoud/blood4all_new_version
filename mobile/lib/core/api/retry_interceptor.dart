import 'dart:async';

import 'package:dio/dio.dart';

/// Ré-essaie deux fois les requêtes idempotentes (GET) en cas d'incident
/// réseau transitoire (pas de connexion, délai dépassé) — plan §7.2.
/// N'intervient jamais sur POST/PATCH/DELETE : on ne rejoue pas une écriture
/// dont on ignore si elle a atteint le serveur.
class RetryInterceptor extends Interceptor {
  RetryInterceptor({this.dio, this.delays = const [Duration(milliseconds: 300), Duration(milliseconds: 900)]});

  final Dio? dio;
  final List<Duration> delays;

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    final isRetryable = err.requestOptions.method.toUpperCase() == 'GET' && _isTransient(err.type);
    final attempt = (err.requestOptions.extra['retryAttempt'] as int?) ?? 0;

    if (!isRetryable || attempt >= delays.length) {
      handler.next(err);
      return;
    }

    await Future<void>.delayed(delays[attempt]);
    final options = err.requestOptions;
    options.extra['retryAttempt'] = attempt + 1;
    try {
      final response = await (dio ?? Dio()).fetch(options);
      handler.resolve(response);
    } on DioException catch (retryError) {
      handler.next(retryError);
    }
  }

  bool _isTransient(DioExceptionType type) =>
      type == DioExceptionType.connectionError ||
      type == DioExceptionType.connectionTimeout ||
      type == DioExceptionType.receiveTimeout;
}
