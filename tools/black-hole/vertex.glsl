// A full-viewport plane. The submitted fragment shader uses gl_FragCoord.
void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
