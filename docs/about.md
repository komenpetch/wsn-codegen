# About

WSN-CodeGen is the prototype of an automatic code generation framework from pattern-based
Event-B models for wireless sensor networks. It was developed in the Digital Engineering
programme of the College of Computing, Prince of Songkla University, Phuket Campus.

It extends the pattern-based formal modelling framework of Intana et al., which packages WSN
modelling reuse as seven event component patterns and a refinement pattern. That framework
delivers verified, reusable models; WSN-CodeGen takes the step after it, turning such a model
into code that compiles and runs in a simulator.

The measured results are on the [case studies](case-studies/index.md#results-at-a-glance) page,
with their limits beside them.

---

## Tool researchers and developers

<div class="person">
<div>
<p><strong>Dr. Thammarsat Visutarrom</strong></p>
<p>Project supervisor</p>
<p>Artificial Intelligence and Systems Engineering, College of Computing</p>
<p>Prince of Songkla University, Phuket Campus</p>
</div>
<img src="assets/author-visutarrom.jpg" alt="Dr. Thammarsat Visutarrom">
</div>

<div class="person">
<div>
<p><strong>Asst. Prof. Dr. Adisak Intana</strong></p>
<p>Author of the pattern-based Event-B modelling framework this work extends</p>
<p>Digital Engineering, College of Computing</p>
<p>Prince of Songkla University, Phuket Campus</p>
</div>
<img src="assets/author-intana.jpg" alt="Asst. Prof. Dr. Adisak Intana">
</div>

<div class="person">
<div>
<p><strong>Komen Nitchaphon</strong></p>
<p>Developer of the tool</p>
<p>Digital Engineering, College of Computing</p>
<p>Prince of Songkla University, Phuket Campus</p>
</div>
<img src="assets/author-nitchaphon.jpg" alt="Komen Nitchaphon">
</div>

To reach the project, open an issue in the
[repository](https://github.com/komenpetch/wsn-codegen/issues).

## Availability

**Published**

- **Tool:** <https://komenpetch.github.io/wsn-codegen/>
- **Source:** <https://github.com/komenpetch/wsn-codegen>, MIT licence, except the stored protocol logic (LGPL and GPL, see
  [How it works](how-it-works.md#7-translated-and-stored)): the engine, the bundled
  pattern extension, the tests and one application-layer example project
- **Example project and its generated files:** on the [documentation page](documentation.md), built from
  the repository's own fixture each time the site is built
- **Rule catalog:** [Translation rules](TRANSLATION_RULES.md), all 39 rules, with the Event-B
  shape, the C++ produced, the storage form assumed, and the pattern events that evidence each
  one; [Rule map](rule-map.md) says which source rule implements which, and is generated from
  the rule source so it cannot drift

**Not published yet**

- the Event-B case-study models, which belong to the advisor's research;
- the module generated from them for each protocol; and
- the protocol test code that is pasted into those modules, with its paste guides.

The case-study pages describe each of these. The simulation harnesses and the dated working notes
behind the measurements are not part of this repository either. Repeating a protocol run from the
start needs the three items above and the harnesses.

## How to cite

Cite the paper that describes the tool: K. Nitchaphon, *WSN-CodeGen: An Automatic Code
Generation Framework from Event-B Models for Wireless Sensor Networks* (submitted). Until
it is published, cite the repository URL together with the commit hash of the version used. The
footer of every page names the commit the site was built from. The paper's accuracy figures were
measured with the generator at commit `7ca40c2`; the
[SensorApp page](case-studies/sensorapp.md) says what has changed since.

## Acknowledgements

Dr. Thammarsat Visutarrom supervised the project. Asst. Prof. Dr. Adisak Intana provided the
pattern-based Event-B modelling framework this work extends and the WSN models it consumes.
