import { describe, expect, it } from 'vitest';
import { EULA_LINE, eulaPending, imageForJava, JAVA_LINE, requiredJava } from './prompts';

describe('console prompts', () => {
  it('recognises unsupported Java and the version needed', () => {
    const line =
      'java.lang.UnsupportedClassVersionError: io/papermc/paperclip/Main has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0';
    expect(JAVA_LINE.test(line)).toBe(true);
    expect(requiredJava([line])).toBe(21);
    expect(
      requiredJava(['*** Please update: this server requires running the server with Java 25 or newer']),
    ).toBe(25);
    expect(JAVA_LINE.test('Done (3.2s)!')).toBe(false);
  });
  it('recognises the Minecraft EULA message', () => {
    expect(
      EULA_LINE.test(
        '[ServerMain/INFO]: You need to agree to the EULA in order to run the server. Go to eula.txt for more info.',
      ),
    ).toBe(true);
    expect(EULA_LINE.test('Done (3.2s)!')).toBe(false);
  });
  it('reads eula.txt', () => {
    const fresh =
      '#By changing the setting below to TRUE you are indicating your agreement to our EULA (https://aka.ms/MinecraftEULA).\n#Sat Nov 28 22:27:59 UTC 2026\neula=false\n';
    expect(eulaPending(fresh)).toBe(true);
    expect(eulaPending('eula=true\n')).toBe(false);
    expect(eulaPending('# Accepted\r\neula = TRUE\r\n')).toBe(false);
    expect(eulaPending('#eula=true\neula=false')).toBe(true);
    expect(eulaPending(null)).toBe(false);
  });
  it('finds the image for a Java version', () => {
    const images = { 'Java 17': 'ghcr.io/x/java:17', 'Java 21': 'ghcr.io/x/java:21' };
    expect(imageForJava(images, 21)).toBe('ghcr.io/x/java:21');
    expect(imageForJava(images, 25)).toBeNull();
    expect(imageForJava(images, null)).toBeNull();
  });
});
