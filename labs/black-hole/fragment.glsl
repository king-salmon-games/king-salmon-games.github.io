/////////////////////////////////////////////////////
//// CS 8803/4803 CGAI: Computer Graphics in AI Era
//// Final : Josh Hall
/////////////////////////////////////////////////////

uniform vec2 iResolution;
uniform float iTime;
uniform vec3 iShot;
#define M_PI 3.1415925585
#define Epsilon 1e-6

//============================================================================
// Start Assignment 1 duplicated code copied from my own submitted fragment.glsl
//============================================================================
struct Camera {
    vec3 origin;
    vec3 lookAt;
    vec3 up;
    vec3 right;
    float aspectRatio;
};

struct Ray {
    vec3 ori;
    vec3 dir;
};

struct Sphere {
    vec3 ori;
    float r;
    int matId;
};

struct Light {
    vec3 position;
    vec3 Ia;
    vec3 Id;
    vec3 Is;
};

struct Hit {
    float t;
    vec3 p;
    vec3 normal;
    int matId;
};

struct Material {
    vec3 ka;   // Ambient coefficient.
    vec3 kd;   // Diffuse coefficient.
    vec3 ks;   // Reflected specular coefficient.
    float shininess; // Shininess of the material.

    vec3 kr;   // Reflected coefficient.
};
///////////////////////////////////////// END

//============================================================================
// Global scene data.
//============================================================================
Camera camera;
Sphere blackHole;
vec3 directionTowardsDarkness;
vec3 worldUp;
vec3 lookRight;
vec3 lookUp;
vec2 uv;
vec3 color;
const vec3 DEFAULT_COLOR = vec3(0.20, 0.25, 0.35);
const vec3 BLACK_HOLE_COLOR = vec3(0.0, 0.0, 0.0);
const vec3 SPACE_COLOR = vec3(0.005, 0.008, 0.02);
const vec3 STAR_COLOR = vec3(1.0, 0.95, 0.85);
const vec3 STAR_DIRECTION = vec3(0.25, -0.15, -1.0);
const float STAR_GRID_SIZE = 80.0;
const float STAR_DENSITY = 0.15;
const float STAR_RADIUS = 0.16;
const int BLACK_HOLE_MAT_ID = 0;
const float PHOTON_STEP_SIZE = 0.1;
const int MAX_PHOTON_STEPS = 512;
const float ESCAPE_RADIUS = 20.0;
const float DISK_INNER_RADIUS = 3.0;
const float DISK_OUTER_RADIUS = 5.0;
const float DISK_HALF_HEIGHT = 0.20;
const float DISK_EDGE_FADE = 0.20;
const vec3 DISK_COLOR = vec3(1.0, 0.55, 0.15);
const vec3 DISK_HOT_COLOR = vec3(1.0, 0.95, 0.80);
const vec3 DISK_WARM_COLOR = vec3(1.0, 0.55, 0.15);
const vec3 DISK_COOL_COLOR = vec3(0.35, 0.06, 0.01);
const vec3 PHOTON_COLOR = vec3(0.2, 0.8, 1.0);
const float PHOTON_CORE_RADIUS = 3.0;
const float PHOTON_GLOW_RADIUS = 16.0;
const float PHOTON_INTENSITY = 3.0;
const float PHOTON_STEPS_PER_SECOND = 60.0;
const int TRAIL_STEPS = 45;
const float TRAIL_CORE_RADIUS = 1.5;
const float TRAIL_GLOW_RADIUS = 8.0;
const float TRAIL_INTENSITY = 1.2;

//============================================================================
// Start Assignment duplicated code copied from my own submitted fragments
//============================================================================
const Hit noHit = Hit(
                 /* time or distance */ -1.0, 
                 /* hit position */     vec3(0), 
                 /* hit normal */       vec3(0), 
                 /* hit material id*/   -1);
Ray getPrimaryRay(vec2 uv) {
    return Ray(camera.origin, normalize(camera.lookAt +
        (uv.x - 0.5) * camera.right * camera.aspectRatio +
        (uv.y - 0.5) * camera.up));
}
Hit hitSphere(const Ray r, const Sphere s) {
    Hit hit = noHit;
    vec3 direction = r.dir;
    vec3 m = r.ori - s.ori;
    float a = dot(direction, direction);
    float b = 2.0 * dot(m, direction);
    float radiusSquared = s.r * s.r;
    float c = dot(m, m) - radiusSquared;
    float delta = b * b - 4.0 * a * c;
    if(delta < 0.0)
        return noHit;
    float tNear = (-b - sqrt(delta)) / (2.0 * a);
    float tFar = (-b + sqrt(delta)) / (2.0 * a);
    float t = 0.0;
    if(tNear > Epsilon) {
        t = tNear;
    } else if(tFar > Epsilon) {
        t = tFar;
    } else {
        return noHit;
    }
    vec3 hitPoint = r.ori + t * direction;
    vec3 hitNormal = normalize(hitPoint - s.ori);
    return Hit(t, hitPoint, hitNormal, s.matId);
}
float rand(vec2 co) {
    return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}
vec3 aces_tonemap(vec3 color) {
    mat3 m1 = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    mat3 m2 = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    vec3 v = m1 * color;
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return pow(clamp(m2 * (a / b), 0.0, 1.0), vec3(1.0 / 2.2));
}
float dist_to_segment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    // Compute the projection factor and clamp it between 0 and 1.
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    // Return the distance from p to the closest point on the segment.
    return length(pa - h * ba);
}
///////////////////////////////////////// END

void initScene() {
    blackHole.ori = vec3(0.0, 0.0, 0.0);
    blackHole.r = 1.0;
    blackHole.matId = BLACK_HOLE_MAT_ID;
    camera.origin = vec3(0.0, 2.8, 9.6);
    directionTowardsDarkness = blackHole.ori - camera.origin;
    camera.lookAt = normalize(directionTowardsDarkness);
    worldUp = vec3(0.0, 1.0, 0.0);
    lookRight = cross(camera.lookAt, worldUp);
    camera.right = normalize(lookRight);
    lookUp = cross(camera.right, camera.lookAt);
    camera.up = normalize(lookUp);
    camera.aspectRatio = iResolution.x / iResolution.y;
    color = DEFAULT_COLOR;
}

float makeBlackHoleImpact(Ray ray) {
    vec3 relativePosition = ray.ori - blackHole.ori;
    float relativeDistance = length(relativePosition);
    float schwarzschildRadius = blackHole.r;
    vec3 crossProduct = cross(relativePosition, ray.dir);
    float perpendicularDistance = length(crossProduct);
    float correctionFactor = sqrt(1.0 - schwarzschildRadius / relativeDistance);
    return perpendicularDistance / correctionFactor;
}

bool isCaptured(Ray ray) {
    vec3 relativePosition = ray.ori - blackHole.ori;
    float impactParameter = makeBlackHoleImpact(ray);
    float criticalImpactParameter = (3.0 * sqrt(3.0) / 2.0) * blackHole.r;
    float alignment = dot(relativePosition, ray.dir);
    bool isTowards = alignment < 0.0;
    return isTowards && impactParameter < criticalImpactParameter;
}

vec3 makePhotonAcceleration(vec3 relativePosition, float impactParameter) {
    float relativeDistance = length(relativePosition);
    float schwarzschildRadius = blackHole.r;
    float impactSquared = impactParameter * impactParameter;
    float geodesicDenominator = pow(relativeDistance, 5.0);
    float geodesicNumerator = -1.5 * schwarzschildRadius * impactSquared;
    float accelerationFactor = geodesicNumerator / geodesicDenominator;
    return accelerationFactor * relativePosition;
}

vec3 makePhotonVelocity(Ray ray) {
    vec3 relativePosition = ray.ori - blackHole.ori;
    float relativeDistance = length(relativePosition);
    vec3 radialDirection = normalize(relativePosition);
    float radialAmount = dot(ray.dir, radialDirection);
    vec3 radialComponent = radialAmount * radialDirection;
    vec3 tangentialComponent = ray.dir - radialComponent;
    float schwarzschildRadius = blackHole.r;
    float correctionFactor = sqrt(1.0 - schwarzschildRadius / relativeDistance);
    vec3 correctedTangential = tangentialComponent / correctionFactor;
    return radialComponent + correctedTangential;
}

vec3 makeStarfield(vec3 direction) {
    vec3 starDirection = normalize(STAR_DIRECTION);
    float alignment = dot(direction, starDirection);
    float brightness = smoothstep(0.99998, 1.0, alignment);
    vec3 starColor = STAR_COLOR * brightness;
    vec3 gridPosition = normalize(direction) * STAR_GRID_SIZE;
    vec3 cellID = floor(gridPosition);
    vec3 localPosition = fract(gridPosition);
    vec2 seed = cellID.xy + vec2(37.0, 239.0) * cellID.z;
    float randomValue = rand(seed);
    if(randomValue < STAR_DENSITY) {
        float randomX = rand(seed + vec2(13.1, 7.2));
        float randomY = rand(seed + vec2(31.7, 19.3));
        float randomZ = rand(seed + vec2(53.2, 41.8));
        vec3 starPosition = vec3(randomX, randomY, randomZ);
        starPosition = 0.2 + starPosition * 0.6;
        float dist = distance(localPosition, starPosition);
        brightness = 1.0 - smoothstep(0.0, STAR_RADIUS, dist);
        float intensity = 0.3 + 0.7 * rand(seed + vec2(17.5, 83.2));
        starColor = starColor + STAR_COLOR * brightness * intensity;
    }
    return SPACE_COLOR + starColor;
}

float makeDiskNoise(vec2 position) {
    vec2 cellID = floor(position);
    vec2 localPosition = fract(position);
    // from assignment 3 ... noise3()
    localPosition = localPosition * localPosition * (3.0 - 2.0 * localPosition);
    float bottomLeft = rand(cellID);
    float bottomRight = rand(cellID + vec2(1.0, 0.0));
    float topLeft = rand(cellID + vec2(0.0, 1.0));
    float topRight = rand(cellID + vec2(1.0, 1.0));
    float bottom = mix(bottomLeft, bottomRight, localPosition.x);
    float top = mix(topLeft, topRight, localPosition.x);
    return mix(bottom, top, localPosition.y);
}

vec2 rotateDisk(vec2 diskPosition, float angle) {
    float cosTheta = cos(angle);
    float sinTheta = sin(angle);
    mat2 rotationMatrix = mat2(cosTheta, sinTheta, -sinTheta, cosTheta);
    return rotationMatrix * diskPosition;
}

float makeDiskGas(vec2 diskPosition, float diskRadius) {
    float diskWidth = DISK_OUTER_RADIUS - DISK_INNER_RADIUS;
    float distanceFromInner = diskRadius - DISK_INNER_RADIUS;
    float normalizedRadius = distanceFromInner / diskWidth;
    normalizedRadius = clamp(normalizedRadius, 0.0, 1.0);
    float innerSpeed = 0.5;
    float outerSpeed = 0.3;
    float rotationSpeed = mix(innerSpeed, outerSpeed, normalizedRadius);
    float rotationAngle = iTime * rotationSpeed;
    vec2 rotatedPosition = rotateDisk(diskPosition, -rotationAngle);
    float broadNoise = makeDiskNoise(rotatedPosition * 1.2);
    float distortion = (broadNoise - 0.5) * 0.08;
    float warpedRadius = diskRadius + distortion;
    float horizontal = warpedRadius * 8.0;
    float vertical = rotatedPosition.x * 0.8;
    vec2 noiseCoordinates = vec2(horizontal, vertical);
    float frequency = 1.0;
    float amplitude = 1.0;
    float accumulatedNoise = 0.0;
    float totalAmplitude = 0.0;
    for(int i = 0; i < 3; i++) {
        float timeOffset = iTime * (1.0 + float(i)) * 0.4;
        if(i == 0) {
            timeOffset = 0.0;
        }
        vec2 scaledCoordinates = noiseCoordinates * frequency;
        float sineX = sin(scaledCoordinates.y * 2.4 + timeOffset);
        float sineY = sin(scaledCoordinates.x * 2.6 + timeOffset);
        vec2 turbulence = vec2(sineX, sineY);
        turbulence = turbulence * 0.022 * frequency;
        vec2 offset = vec2(float(i)) * 167.0;
        vec2 sampleCoordinates = scaledCoordinates + offset + turbulence;
        float layerNoise = makeDiskNoise(sampleCoordinates);
        accumulatedNoise += layerNoise * amplitude;
        totalAmplitude += amplitude;
        frequency *= 2.1;
        amplitude *= 0.5;
    }
    return accumulatedNoise / totalAmplitude;
}

vec3 makeDiskColor(float diskRadius) {
    float diskWidth = DISK_OUTER_RADIUS - DISK_INNER_RADIUS;
    float distanceFromInner = diskRadius - DISK_INNER_RADIUS;
    float normalizedRadius = distanceFromInner / diskWidth;
    normalizedRadius = clamp(normalizedRadius, 0.0, 1.0);
    float innerBlend = smoothstep(0.0, 0.35, normalizedRadius);
    vec3 innerColor = mix(DISK_HOT_COLOR, DISK_WARM_COLOR, innerBlend);
    float outerBlend = smoothstep(0.35, 1.0, normalizedRadius);
    return mix(innerColor, DISK_COOL_COLOR, outerBlend);
}

float makeDiskDensity(vec3 samplePosition) {
    float diskRadius = length(samplePosition.xz);
    float height = abs(samplePosition.y);
    if(height >= DISK_HALF_HEIGHT) {
        return 0.0;
    }
    if(diskRadius <= DISK_INNER_RADIUS) {
        return 0.0;
    }
    if(diskRadius >= DISK_OUTER_RADIUS) {
        return 0.0;
    }
    float verticalDensity = 1.0 - smoothstep(0.0, DISK_HALF_HEIGHT, height);
    float innerFadeEnd = DISK_INNER_RADIUS + DISK_EDGE_FADE;
    float innerDensity = smoothstep(DISK_INNER_RADIUS, innerFadeEnd, diskRadius);
    float outerFadeStart = DISK_OUTER_RADIUS - DISK_EDGE_FADE;
    float outerDensity = 1.0 - smoothstep(outerFadeStart, DISK_OUTER_RADIUS, diskRadius);
    return verticalDensity * innerDensity * outerDensity;
}

float makeDopplerFactor(vec3 samplePosition, vec3 photonVelocity) {
    vec3 diskAxis = vec3(0.0, 1.0, 0.0);
    vec3 orbitalDirection = cross(samplePosition, diskAxis);
    orbitalDirection = normalize(orbitalDirection);
    float diskRadius = length(samplePosition.xz);
    float schwarzschildRadius = blackHole.r;
    float numerator = schwarzschildRadius;
    float denominator = 2.0 * (diskRadius - schwarzschildRadius);
    float beta = sqrt(numerator / denominator);
    vec3 radialDirection = normalize(samplePosition);
    float relativeDistance = length(samplePosition);
    float radialAmount = dot(photonVelocity, radialDirection);
    vec3 radialComponent = radialAmount * radialDirection;
    vec3 tangentialComponent = photonVelocity - radialComponent;
    float correctionFactor = sqrt(1.0 - schwarzschildRadius / relativeDistance);
    vec3 correctedTangential = tangentialComponent * correctionFactor;
    vec3 localVelocity = radialComponent + correctedTangential;
    vec3 lightDirection = normalize(-localVelocity);
    float alignment = dot(orbitalDirection, lightDirection);
    float betaSquared = beta * beta;
    float gamma = 1.0 / sqrt(1.0 - betaSquared);
    float velocityAlignment = beta * alignment;
    float dopplerDenominator = gamma * (1.0 - velocityAlignment);
    return 1.0 / dopplerDenominator;
}

vec3 makeDopplerColor(vec3 gasColor, float dopplerFactor) {
    float shiftAmount = dopplerFactor - 1.0;
    float shiftStrength = 0.6;
    shiftAmount = shiftAmount * shiftStrength;
    shiftAmount = clamp(shiftAmount, -0.5, 0.5);
    float redMultiplier = 1.0 - shiftAmount;
    float greenMultiplier = 1.0;
    float blueMultiplier = 1.0 + shiftAmount;
    vec3 colorMultiplier = vec3(redMultiplier, greenMultiplier, blueMultiplier);
    return gasColor * colorMultiplier;
}

float makeGravitationalRedshift(vec3 samplePosition, float observerDistance) {
    float schwarzschildRadius = blackHole.r;
    float emitterDistance = length(samplePosition);
    float emitterRatio = schwarzschildRadius / emitterDistance;
    float numerator = 1.0 - emitterRatio;
    float observerRatio = schwarzschildRadius / observerDistance;
    float denominator = 1.0 - observerRatio;
    float redshiftRatio = numerator / denominator;
    return sqrt(redshiftRatio);

}

vec4 sampleDiskVolume(vec3 samplePosition) {
    float density = makeDiskDensity(samplePosition);
    if(density <= 0.0) {
        return vec4(0.0);
    }
    vec2 diskPosition = samplePosition.xz;
    float diskRadius = length(diskPosition);
    vec3 baseColor = makeDiskColor(diskRadius);
    float gasNoise = makeDiskGas(diskPosition, diskRadius);
    float gasContrast = smoothstep(0.2, 0.8, gasNoise);
    float brightness = mix(0.35, 1.0, gasContrast);
    vec3 gasColor = baseColor * brightness;
    float sigma = density * 8.0;
    return vec4(gasColor, sigma);
}

vec3 tracePhoton(Ray ray) {
    vec3 relativePosition = ray.ori - blackHole.ori;
    float observerDistance = length(relativePosition);
    vec3 photonVelocity = makePhotonVelocity(ray);
    float impactParameter = makeBlackHoleImpact(ray);
    vec3 accumulatedColor = vec3(0.0);
    float T = 1.0;
    for(int i = 0; i < MAX_PHOTON_STEPS; i++) {
        float relativeDistance = length(relativePosition);
        if(relativeDistance <= blackHole.r) {
            return accumulatedColor + T * BLACK_HOLE_COLOR;
        }
        float alignment = dot(relativePosition, photonVelocity);
        bool isMovingAway = alignment > 0.0;
        if(relativeDistance >= ESCAPE_RADIUS && isMovingAway) {
            vec3 escapedDirection = normalize(photonVelocity);
            vec3 backgroundColor = makeStarfield(escapedDirection);
            return accumulatedColor + T * backgroundColor;
        }
        vec3 previousPosition = relativePosition;
        vec3 photonAcceleration = makePhotonAcceleration(relativePosition, impactParameter);
        photonVelocity += photonAcceleration * PHOTON_STEP_SIZE;
        relativePosition += photonVelocity * PHOTON_STEP_SIZE;
        vec3 displacement = relativePosition - previousPosition;
        float segmentLength = length(displacement);
        vec3 samplePosition = mix(previousPosition, relativePosition, 0.5);
        vec4 volume = sampleDiskVolume(samplePosition);
        if(volume.a > 0.0) {
            float dopplerFactor = makeDopplerFactor(samplePosition, photonVelocity);
            float gravitationalFactor = makeGravitationalRedshift(samplePosition, observerDistance);
            float combinedFactor = dopplerFactor * gravitationalFactor;
            float brightnessBoost = pow(combinedFactor, 4.0);
            vec3 shiftedColor = makeDopplerColor(volume.rgb, combinedFactor);
            volume.rgb = shiftedColor * brightnessBoost;
        }
        float sigma = volume.a;
        float segment = exp(-sigma * segmentLength);
        float segmentOpacity = 1.0 - segment;
        vec3 contribution = T * segmentOpacity * volume.rgb;
        accumulatedColor = accumulatedColor + contribution;
        T = T * segment;
        if(T < 0.001) {
            return accumulatedColor;
        }
    }
    return vec3(1.0, 0.0, 1.0);
}

vec3 makePhotonOrigin(vec2 clickPosition) {
    float centeredX = clickPosition.x - 0.5;
    float centeredY = clickPosition.y - 0.5;
    float correctedX = centeredX * camera.aspectRatio;
    vec3 relativePosition = camera.origin - blackHole.ori;
    float planeDistance = length(relativePosition);
    float horizontalDistance = correctedX * planeDistance;
    float verticalDistance = centeredY * planeDistance;
    vec3 horizontalOffset = camera.right * horizontalDistance;
    vec3 verticalOffset = camera.up * verticalDistance;
    return blackHole.ori + horizontalOffset + verticalOffset;
}

vec3 makePhotonDirection(vec2 clickPosition) {
    vec3 photonDirection;
    if(clickPosition.x < 0.5) {
        photonDirection = camera.right;
    } else {
        photonDirection = -camera.right;
    }
    return photonDirection;
}

vec2 projectPhotonPosition(vec3 relativePosition) {
    vec3 worldPosition = blackHole.ori + relativePosition;
    vec3 cameraToPhoton = worldPosition - camera.origin;
    float horizontalDistance = dot(cameraToPhoton, camera.right);
    float verticalDistance = dot(cameraToPhoton, camera.up);
    float depth = dot(cameraToPhoton, camera.lookAt);
    float projectedX = horizontalDistance / depth;
    float projectedY = verticalDistance / depth;
    float correctedX = projectedX / camera.aspectRatio;
    float normalizedX = correctedX + 0.5;
    float normalizedY = projectedY + 0.5;
    vec2 normalizedPosition = vec2(normalizedX, normalizedY);
    return normalizedPosition * iResolution.xy;
}

vec3 renderPhoton(vec2 pixelPosition) {
    if(iShot.z < 0.0) {
        return vec3(0.0);
    }
    vec3 photonOrigin = makePhotonOrigin(iShot.xy);
    vec3 relativePosition = photonOrigin - blackHole.ori;
    float startingDistance = length(relativePosition);
    if(startingDistance <= blackHole.r + Epsilon) {
        return vec3(0.0);
    }
    vec3 photonDirection = makePhotonDirection(iShot.xy);
    Ray photonRay;
    photonRay.ori = photonOrigin;
    photonRay.dir = photonDirection;
    vec3 photonVelocity = makePhotonVelocity(photonRay);
    float impactParameter = makeBlackHoleImpact(photonRay);
    float photonAge = iTime - iShot.z;
    float elapsedSteps = photonAge * PHOTON_STEPS_PER_SECOND;
    int stepsToRun = int(elapsedSteps);
    int maximumLifetime = MAX_PHOTON_STEPS + TRAIL_STEPS;
    if(stepsToRun >= maximumLifetime) {
        return vec3(0.0);
    }
    float trailBrightness = 0.0;
    for(int i = 0; i < MAX_PHOTON_STEPS; i++) {
        if(i >= stepsToRun) {
            break;
        }
        vec3 previousPosition = relativePosition;
        vec3 photonAcceleration = makePhotonAcceleration(relativePosition, impactParameter);
        vec3 velocityChange = photonAcceleration * PHOTON_STEP_SIZE;
        photonVelocity = photonVelocity + velocityChange;
        vec3 positionChange = photonVelocity * PHOTON_STEP_SIZE;
        relativePosition = relativePosition + positionChange;
        float relativeDistance = length(relativePosition);
        if(relativeDistance <= blackHole.r) {
            return PHOTON_COLOR * trailBrightness;
        }
        float alignment = dot(relativePosition, photonVelocity);
        bool isMovingAway = alignment > 0.0;

        if(relativeDistance >= ESCAPE_RADIUS && isMovingAway) {
            return PHOTON_COLOR * trailBrightness;
        }
        int segmentAge = stepsToRun - (i + 1);
        if(segmentAge < TRAIL_STEPS) {
            vec2 previousScreenPosition = projectPhotonPosition(previousPosition);
            vec2 currentScreenPosition = projectPhotonPosition(relativePosition);
            float segmentDistance = dist_to_segment(pixelPosition, previousScreenPosition, currentScreenPosition);
            float trailCore = 1.0 - smoothstep(0.0, TRAIL_CORE_RADIUS, segmentDistance);
            float trailGlow = 1.0 - smoothstep(0.0, TRAIL_GLOW_RADIUS, segmentDistance);
            float segmentBrightness = trailCore * TRAIL_INTENSITY;
            segmentBrightness += trailGlow * 0.4;
            float normalizedAge = float(segmentAge) / float(TRAIL_STEPS);
            float fade = 1.0 - normalizedAge;
            segmentBrightness = segmentBrightness * fade;
            trailBrightness = max(trailBrightness, segmentBrightness);
        }
    }
    vec2 photonPosition = projectPhotonPosition(relativePosition);
    if(stepsToRun >= MAX_PHOTON_STEPS) {
        return PHOTON_COLOR * trailBrightness;
    }
    float distanceToPhoton = distance(pixelPosition, photonPosition);
    float core = 1.0 - smoothstep(0.0, PHOTON_CORE_RADIUS, distanceToPhoton);
    float glow = 1.0 - smoothstep(0.0, PHOTON_GLOW_RADIUS, distanceToPhoton);
    float coreBrightness = core * PHOTON_INTENSITY;
    float glowBrightness = glow * 0.5;
    float totalBrightness = coreBrightness + glowBrightness + trailBrightness;
    return PHOTON_COLOR * totalBrightness;
}

void main() {
    initScene();
    uv = gl_FragCoord.xy / iResolution.xy;
    Ray ray = getPrimaryRay(uv);
    color = tracePhoton(ray);
    vec3 photonColor = renderPhoton(gl_FragCoord.xy);
    color = color + photonColor;
    float exposure = 0.65;
    color = color * exposure;
    color = aces_tonemap(color);
    gl_FragColor = vec4(color, 1.);
}