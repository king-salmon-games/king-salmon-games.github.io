#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 uv;
uniform sampler3D weather;
uniform float time;
out vec4 color;

// All three axes use image heights. The tower sits behind the cloud at z > 0.
const vec2 signUV = vec2(.333, .178);
const vec2 aspect = vec2(1672.0 / 941.0, 1.0);

float puff(vec3 p, vec3 r) {
    return (1.0 - length(p/r)) * min(r.y,r.z);
}

// An inclined bank of overlapping updrafts surrounds a thinner passage at
// the crown of the tower. Both the surface and the interior evolve in 3D.
float shape(vec3 p) {
    vec3 q = p;
    q.y += .18*q.x + .022*sin(q.x*8.0 + q.z*3.0 - time*.25);
    float bank = puff(q - vec3(.0,.086,.0), vec3(.50,.186,.196));
    bank = max(bank, puff(q - vec3(-.272,.02,.026), vec3(.232,.159,.156)));
    bank = max(bank, puff(q - vec3(.216,.051,-.026), vec3(.213,.158,.143)));
    bank = max(bank, puff(q - vec3(.411,.111,.037), vec3(.153,.113,.119)));
    bank = max(bank, puff(q - vec3(-.215,.21,-.025), vec3(.193,.124,.163)));
    bank = max(bank, puff(q - vec3(-.358,.207,.025), vec3(.166,.100,.112)));
    bank = max(bank, puff(q - vec3(.034,.185,-.081),vec3(.201,.092,.096)));
    bank = max(bank, puff(q - vec3(.191,.155,-.124),vec3(.169,.098,.094)));
    vec2 opening = p.xy - vec2(-.021 + .076*p.z, .015 + .018*sin(.48*time));
    opening.y += .34*opening.x + .013*sin(17.0*p.x + 5.0*p.z - .54*time);
    float gap = length(opening*vec2(.36,1.0)) - .093;
    bank = min(bank, gap);
    // Smaller turrets break up the far bank around the shaft of light.
    bank = max(bank,puff(q - vec3(-.164,.087,.086),vec3(.114,.065,.063)));
    bank = max(bank,puff(q - vec3(.166,-.086,.035),vec3(.107,.064,.079)));
    // A nearer, curling shelf casts a moving shadow across the facade.
    vec3 curl = p;
    curl.y += .17*p.x - .042*sin(8.5*p.x + time*.27);
    bank = max(bank,puff(curl - vec3(-.105,.228,-.221), vec3(.293,.068,.077)));
    bank = max(bank,puff(curl - vec3(-.290,.076,-.105), vec3(.165,.077,.097)));
    return bank;
}

vec3 advect(vec3 p) {
    vec3 wind = vec3(.020,-.006,.009)*time;
    p.y += .022*sin(10.0*p.x + 6.0*p.z - .45*time);
    p.x += .016*sin(10.0*p.y + 5.0*p.z + .35*time);
    return p - wind;
}

float density(vec3 p) {
    float edge = shape(p);
    if (edge < -.15) return 0.0;
    vec3 q = advect(p);
    vec2 a = texture(weather, q * .58 + .422).rg;
    vec2 b = texture(weather, q * 1.58 + vec3(.05,.011*time,.63)).rg;
    vec2 c = texture(weather, q * 4.2 - .068*a.g).rg;
    vec2 d = texture(weather, q * 12.3 - .056*b.g).rg;
    float billows = dot(a-.5, vec2(.095,.081)) + dot(b-.5, vec2(.045,.051))
                  + dot(c-.5, vec2(.020,.021)) + dot(d-.5,vec2(.009,.009));
    float body = smoothstep(-.009,.019, edge + billows);
    return body * (.7 + .3*b.r);
}

// Self-shadowing from the warm cavern and the cooler light above the city.
vec3 scatterLight(vec3 p, vec3 core, float pulse) {
    vec3 toLight = core - p;
    // The luminous interior extends along the rising flank of the bank.
    float branch = clamp(p.x, -.34,.335);
    toLight += vec3(branch, -.22*branch + .039*sin(13.0*branch + .33*time), -.108-.049*cos(16.0*branch-.43*time));
    float radius = length(toLight);
    vec3 L = toLight / max(.001, radius);
    float fog = .46*density(p + .017*L) + .89*density(p + .050*L)
              + 1.12*density(p + .114*L);
    vec3 up = vec3(.56, -.82, .08);
    float skyFog = .8*density(p + .022*up) + 1.25*density(p + .080*up);
    float light = exp(-2.8*skyFog);
    vec3 ambient = mix(vec3(.057,.068,.254),vec3(.43,.53,1.10),light);
    float direct = exp(-2.02*fog);
    float diffuse = exp(-1.04*fog);
    float energy = pulse / (1.0 + 49.0*radius*radius);
    vec3 ember = vec3(4.45,.66,.143)*diffuse + vec3(4.8,2.02,.50)*direct;
    return ambient + energy*ember;
}

void main() {
    color = vec4(0);
    vec2 screen = (uv - signUV)*aspect;
    // Bound the distant cloud, keeping all rays clear of the foreground roof.
    float limit = (1.0-smoothstep(.54,.644,screen.x + .58*screen.y)) * (1.0-smoothstep(.56,.65,screen.y));
    if (limit == 0.0) return;
    vec3 ray = normalize(vec3(screen*.42,1));
    vec3 core = vec3(.009+.02*sin(time*.43), .056+.026*cos(time*.56), -.059);
    float pulse = .91 + .12*sin(time*.80) + .065*sin(time*1.48);
    const int count = 72;
    float stepSize = .76 / (float(count)*ray.z);
    float jitter = fract(52.982*fract(dot(gl_FragCoord.xy, vec2(.06711,.005837))));
    vec3 p = vec3(screen,0) + ray*(stepSize*jitter - .38/ray.z);
    vec3 radiance = vec3(0);
    float through = 1.0;
    for (int i=0; i<count; i++) {
        float rho = density(p);
        // Dilute suspended vapor scatters light even between dense lobes.
        vec3 d = (p-core-vec3(0,.01,.135))/vec3(.318,.19,.172);
        float mist = .123*exp(-dot(d,d));
        // Fold narrow strands of vapor across the upper floors and the sign.
        vec3 wisp = p - vec3(-.012,.018+.045*sin(.64*time),-.197);
        wisp.y += .27*wisp.x + .016*sin(wisp.x*18.0-.8*time);
        wisp /= vec3(.27,.038,.092);
        float strand = texture(weather,advect(p)*vec3(1.72,4.2,2.36)+.29).r;
        mist += .51*exp(-dot(wisp,wisp))*smoothstep(.17,.80,strand);
        vec3 w = (p-vec3(-.08,.387,-.09))/vec3(.40,.108,.16);
        vec2 drift = texture(weather, advect(p)*vec3(1.42,3.7,1.2)).rg;
        float low = exp(-dot(w,w)) * drift.r;
        vec3 tail = p - vec3(-.12,.405,-.109);
        tail.y += .25*tail.x + .04*sin(9.0*tail.x+3.0*tail.z+.41*time);
        tail /= vec3(.31,.043,.102);
        float tendril = exp(-dot(tail,tail))*smoothstep(.32,.76,drift.r+.24*drift.g);
        mist += .28*tendril;
        float extinction = 72.0*rho + 30.0*mist + 8.6*low;
        if (extinction > .009) {
            vec3 source = mix(vec3(.29,.262,.69), vec3(1.68,.51,.335)*pulse,
                              30.0*mist/(30.0*mist+8.6*low+.0001));
            if (rho > .001) {
                vec3 lit = scatterLight(p,core,pulse);
                source = mix(source,lit,72.0*rho/extinction);
            }
            float scatter = 1.0 - exp(-extinction*stepSize);
            radiance += through * scatter * source;
            through *= 1.0 - scatter;
            if (through < .005) break;
        }
        p += ray*stepSize;
    }
    // Tone map in linear light and return premultiplied sRGB over clear sky.
    float alpha = 1.0 - through;
    vec3 mapped = 1.0 - exp(-radiance / max(.0001,alpha));
    color = vec4(sqrt(mapped)*alpha,alpha) * limit;
}
