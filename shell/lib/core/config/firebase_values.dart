import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';

import 'environment.dart';

/// Firebase settings for each flavor (docs/PLAN.md → Decision 7). The shell
/// only uses Firebase for App Check and native Google sign-in; all game data
/// goes through the web app. These values are public identifiers, not secrets.
///
/// UAT has no Firebase project of its own and shares dev's.
class FirebaseValues {
  const FirebaseValues._({
    required this.projectId,
    required this.messagingSenderId,
    required this.androidAppId,
    required this.androidApiKey,
    required this.iosAppId,
    required this.iosApiKey,
    required this.webClientId,
    required this.iosClientId,
  });

  final String projectId;
  final String messagingSenderId;
  final String androidAppId;
  final String androidApiKey;
  final String iosAppId;
  final String iosApiKey;

  /// OAuth "Web client" of the project. Native Google sign-in asks for an ID
  /// token with this audience so Firebase Auth on the web side accepts it.
  /// Created when Google sign-in is enabled in the Firebase console.
  final String webClientId;

  /// OAuth iOS client, from the project's GoogleService-Info.plist
  /// (`CLIENT_ID`) once Google sign-in is enabled.
  final String iosClientId;

  static const dev = FirebaseValues._(
    projectId: 'sl-arise-dev',
    messagingSenderId: '834830131758',
    androidAppId: '1:834830131758:android:663eb0d1fa06b4078f35bf',
    androidApiKey: 'AIzaSyAA78Mqoh_eLwzJTWzycreOozMHSW_EkPM',
    iosAppId: '1:834830131758:ios:8d8b710568f43c4f8f35bf',
    iosApiKey: 'AIzaSyCzYJEqxyJHw881l6helK5WDwCfFWwqWeI',
    webClientId: '',
    iosClientId: '',
  );

  static const prod = FirebaseValues._(
    projectId: 'sl-arise-prod',
    messagingSenderId: '241367230542',
    androidAppId: '1:241367230542:android:872ac92f47d8e95860fb1f',
    androidApiKey: 'AIzaSyDuCL7P2Aash0Npdby2QGmQt2IHa4vzbe4',
    iosAppId: '1:241367230542:ios:56a798f9bc81700060fb1f',
    iosApiKey: 'AIzaSyB3MAleqtuFoCurSJl1YpO9WBxu5CTueZY',
    webClientId: '',
    iosClientId: '',
  );

  static FirebaseValues of(Environment environment) =>
      environment == Environment.prod ? prod : dev;

  FirebaseOptions get options => FirebaseOptions(
        apiKey: Platform.isIOS ? iosApiKey : androidApiKey,
        appId: Platform.isIOS ? iosAppId : androidAppId,
        messagingSenderId: messagingSenderId,
        projectId: projectId,
        storageBucket: '$projectId.firebasestorage.app',
        iosBundleId: null,
        iosClientId: iosClientId.isEmpty ? null : iosClientId,
      );
}
