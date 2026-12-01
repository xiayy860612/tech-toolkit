package tech.toolkit.platform.oidc;

public record IdpMetadata(
    String authorizationEndpoint,
    String tokenEndpoint,
    String endSessionEndpoint,
    String jwksUri) {}
