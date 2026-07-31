import 'package:dio/dio.dart';

/// Erreur applicative normalisée — miroir côté client de l'enveloppe du
/// backend `{ error: { code, message, details } }` (plan backend §3.2).
///
/// `message` est déjà rédigé en français par le backend quand l'erreur en
/// provient : on l'affiche tel quel. Pour les erreurs purement client
/// (réseau, timeout, inconnues), `message` est absent et la couche de
/// présentation (`AppErrorView`) résout un texte localisé à partir de [code].
class AppException implements Exception {
  const AppException({required this.code, this.message, this.details = const {}});

  final String code;
  final String? message;
  final Map<String, dynamic> details;

  static const codeNetwork = 'NETWORK_ERROR';
  static const codeTimeout = 'TIMEOUT_ERROR';
  static const codeUnknown = 'UNKNOWN_ERROR';
  static const codeUnauthenticated = 'UNAUTHENTICATED';

  /// Construit une [AppException] à partir d'une [DioException] — traduit
  /// l'enveloppe d'erreur du backend si présente, sinon classe l'incident
  /// réseau (pas de connexion, délai dépassé) ou le marque comme inconnu.
  factory AppException.fromDioException(DioException error) {
    final data = error.response?.data;
    if (data is Map && data['error'] is Map) {
      final envelope = data['error'] as Map;
      return AppException(
        code: envelope['code'] as String? ?? codeUnknown,
        message: envelope['message'] as String?,
        details: (envelope['details'] as Map?)?.cast<String, dynamic>() ?? const {},
      );
    }

    switch (error.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
        return const AppException(code: codeNetwork);
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const AppException(code: codeTimeout);
      default:
        return const AppException(code: codeUnknown);
    }
  }

  @override
  String toString() => 'AppException($code${message != null ? ': $message' : ''})';
}
