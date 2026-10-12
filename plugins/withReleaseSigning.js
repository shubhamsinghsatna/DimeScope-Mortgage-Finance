const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signs local release builds (bundleRelease / assembleRelease) with the Play upload key
 * when these Gradle properties are defined — e.g. in $GRADLE_USER_HOME/gradle.properties,
 * never in the repository:
 *
 *   DIMESCOPE_UPLOAD_STORE_FILE=D:/path/to/upload.jks
 *   DIMESCOPE_UPLOAD_STORE_PASSWORD=...
 *   DIMESCOPE_UPLOAD_KEY_ALIAS=upload
 *   DIMESCOPE_UPLOAD_KEY_PASSWORD=...
 *
 * Without them, the template's default (debug) signing is kept, so EAS Build — which
 * injects its own credentials — and local test builds keep working.
 */
const MARKER = '// @generated withReleaseSigning';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes(MARKER)) return cfg;

    gradle = gradle.replace(
      /signingConfigs \{\n/,
      `signingConfigs {
        ${MARKER}
        if (project.hasProperty('DIMESCOPE_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(DIMESCOPE_UPLOAD_STORE_FILE)
                storePassword DIMESCOPE_UPLOAD_STORE_PASSWORD
                keyAlias DIMESCOPE_UPLOAD_KEY_ALIAS
                keyPassword DIMESCOPE_UPLOAD_KEY_PASSWORD
            }
        }
`,
    );
    gradle = gradle.replace(
      /(release \{\n(?:(?!buildTypes)[\s\S])*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig project.hasProperty('DIMESCOPE_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
    );
    if (!gradle.includes("signingConfigs.release : signingConfigs.debug")) {
      throw new Error('withReleaseSigning: could not find the release signingConfig in app/build.gradle');
    }
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
