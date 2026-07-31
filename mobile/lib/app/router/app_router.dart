import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

import '../splash_screen.dart';

part 'app_router.g.dart';

/// Squelette du routeur (lot M0) : une unique route de démarrage.
/// Le lot M1 ajoutera les routes d'authentification, l'écran « en attente »
/// et les redirections par rôle (`redirect:` basé sur l'état de session).
@Riverpod(keepAlive: true)
GoRouter goRouter(Ref ref) {
  return GoRouter(
    initialLocation: '/',
    routes: [
      GoRoute(path: '/', builder: (context, state) => const SplashScreen()),
    ],
  );
}
