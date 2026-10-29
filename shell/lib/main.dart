import 'package:flutter/material.dart';

void main() {
  runApp(
    const MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Text(
            'No environment selected.\n'
                'Please select DEV, UAT, or PROD.',
            textAlign: TextAlign.center,
          ),
        ),
      ),
    ),
  );
}
