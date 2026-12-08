const { getDb, runTransaction } = require('./database');
const { hashPassword } = require('../middleware/auth');
const { calculateSimilarity, shouldFlagDiscrepancy } = require('../utils/similarity');

function seedIfEmpty() {
  const db = getDb();
  const existing = db.prepare('SELECT COUNT(*) AS count FROM teachers').get();
  if (existing && existing.count > 0) {
    return false;
  }

  runTransaction(db, () => {
    const demoPassHash = hashPassword('recallflow123');
    const teacherRes = db
      .prepare('INSERT INTO teachers (name, email, school, password_hash) VALUES (?, ?, ?, ?)')
      .run('Ms. Eleanor Clarke', 'ms.clarke@recallflow.edu', 'St. Jude Academy', demoPassHash);
    const teacherId = Number(teacherRes.lastInsertRowid);

    // 1. Classes & Student Rosters
    const bioClassRes = db
      .prepare('INSERT INTO classes (teacher_id, name, subject, year_group) VALUES (?, ?, ?, ?)')
      .run(teacherId, '10S1 — Combined Science', 'Biology & Chemistry', 'Year 10');
    const bioClassId = Number(bioClassRes.lastInsertRowid);

    const histClassRes = db
      .prepare('INSERT INTO classes (teacher_id, name, subject, year_group) VALUES (?, ?, ?, ?)')
      .run(teacherId, '9H2 — History', 'History', 'Year 9');
    const histClassId = Number(histClassRes.lastInsertRowid);

    const bioStudents = [
      ['Amara', 'Okafor'],
      ['Oliver', 'Bennett'],
      ['Priya', 'Patel'],
      ['Lucas', 'Hargreaves'],
      ['Sofia', 'Alvarez'],
      ['Ethan', 'Gallagher'],
      ['Maya', 'Chen'],
      ['Noah', 'Whitaker'],
      ['Zara', 'Hussain'],
      ['Theo', 'MacLeod'],
      ['Freya', 'Lindholm'],
      ['Callum', 'Davies'],
    ];

    const insertStudent = db.prepare('INSERT INTO students (class_id, first_name, last_name) VALUES (?, ?, ?)');
    const bioStudentIds = {};
    for (const [first, last] of bioStudents) {
      const r = insertStudent.run(bioClassId, first, last);
      bioStudentIds[`${first} ${last}`] = Number(r.lastInsertRowid);
    }

    const histStudents = [
      ['Hannah', 'Kowalski'],
      ['Daniel', 'Osei'],
      ['Isla', 'Campbell'],
      ['Samir', 'Rahman'],
      ['Chloe', 'Fletcher'],
      ['Leo', 'Moretti'],
      ['Ruby', 'Sinclair'],
      ['Aiden', 'Brooks'],
    ];
    for (const [first, last] of histStudents) {
      insertStudent.run(histClassId, first, last);
    }

    // 2. Question Banks
    const bioBankRes = db
      .prepare('INSERT INTO question_banks (teacher_id, title, subject, description) VALUES (?, ?, ?, ?)')
      .run(
        teacherId,
        'GCSE Biology: Cell Biology & Organisation',
        'Biology',
        'Core retrieval bank covering cell structure, transport across membranes, enzymes, and human circulation.'
      );
    const bioBankId = Number(bioBankRes.lastInsertRowid);

    const chemBankRes = db
      .prepare('INSERT INTO question_banks (teacher_id, title, subject, description) VALUES (?, ?, ?, ?)')
      .run(
        teacherId,
        'GCSE Chemistry: Atomic Structure & Bonding',
        'Chemistry',
        'High-frequency factual recall questions on subatomic particles, periodic trends, and chemical bonding.'
      );
    const chemBankId = Number(chemBankRes.lastInsertRowid);

    const histBankRes = db
      .prepare('INSERT INTO question_banks (teacher_id, title, subject, description) VALUES (?, ?, ?, ?)')
      .run(
        teacherId,
        'KS3/GCSE History: Medicine Through Time',
        'History',
        'Chronological retrieval bank from Medieval Four Humours through Germ Theory and modern antibiotics.'
      );
    const histBankId = Number(histBankRes.lastInsertRowid);

    const insertQuestion = db.prepare(
      'INSERT INTO questions (bank_id, topic, question, answer, hint) VALUES (?, ?, ?, ?, ?)'
    );

    const bioQuestions = [
      ['Cell Structure', 'What is the function of ribosomes in a cell?', 'Site of protein synthesis', 'Think about making polypeptides'],
      ['Cell Structure', 'Which organelle is the site of aerobic respiration?', 'Mitochondria', 'Releases energy from glucose'],
      ['Cell Structure', 'State two structures found in plant cells that are absent in animal cells.', 'Cell wall, chloroplasts, and a permanent vacuole (any two)', 'Needed for support and photosynthesis'],
      ['Cell Structure', 'How is genetic material stored in prokaryotic cells compared to eukaryotic cells?', 'As a single circular DNA loop free in the cytoplasm (and plasmids), not inside a nucleus', 'Bacteria have no membrane-bound nucleus'],
      ['Cell Structure', 'Write the equation linking magnification, image size, and actual size.', 'Magnification = Image size / Actual size', 'Remember the I-A-M triangle'],
      ['Transport in Cells', 'Define diffusion.', 'The net movement of particles from an area of higher concentration to an area of lower concentration', 'Passive process down a concentration gradient'],
      ['Transport in Cells', 'Define osmosis precisely.', 'The diffusion of water molecules from a dilute solution to a concentrated solution through a partially permeable membrane', 'Must mention water and partially permeable membrane'],
      ['Transport in Cells', 'How does active transport differ from diffusion?', 'Active transport moves substances against a concentration gradient (low to high) and requires energy from respiration', 'Uses ATP energy'],
      ['Transport in Cells', 'Why do root hair cells have many mitochondria?', 'To release energy from aerobic respiration for active transport of mineral ions from the soil', 'Mineral ions are in lower concentration in soil'],
      ['Enzymes & Digestion', 'What happens to an enzyme when the temperature becomes too high?', 'It denatures — the active site changes shape so the substrate can no longer fit', 'Never say the enzyme "dies"'],
      ['Enzymes & Digestion', 'Which enzyme breaks down starch into simple sugars, and where is it produced?', 'Amylase; produced in the salivary glands, pancreas, and small intestine', 'Starts working in the mouth'],
      ['Enzymes & Digestion', 'State the two functions of bile in digestion.', 'Neutralises stomach acid (alkaline) and emulsifies fats to increase surface area for lipase', 'Made in the liver, stored in the gall bladder'],
      ['Circulatory System', 'Why does the left ventricle have a thicker muscular wall than the right ventricle?', 'It must pump blood at higher pressure all the way around the whole body, not just to the lungs', 'Compare distance blood travels'],
      ['Circulatory System', 'What is the role of valves in veins and the heart?', 'To prevent the backflow of blood and ensure it flows in one direction', 'Veins carry blood at low pressure'],
      ['Circulatory System', 'Name the blood vessel that carries oxygenated blood from the lungs to the heart.', 'Pulmonary vein', 'Pulmonary = lungs; vein = into heart'],
      ['Circulatory System', 'Which component of blood is responsible for clotting at a wound?', 'Platelets', 'Small cell fragments'],
    ];

    const bioQIds = [];
    for (const [topic, q, a, h] of bioQuestions) {
      const r = insertQuestion.run(bioBankId, topic, q, a, h);
      bioQIds.push({ id: Number(r.lastInsertRowid), topic, q, a, h });
    }

    const chemQuestions = [
      ['Atomic Structure', 'State the relative mass and relative charge of a neutron.', 'Relative mass = 1, relative charge = 0', 'Found in the nucleus'],
      ['Atomic Structure', 'What is an isotope?', 'Atoms of the same element with the same number of protons but a different number of neutrons', 'Same atomic number, different mass number'],
      ['Atomic Structure', 'Why do atoms have no overall electrical charge?', 'They have equal numbers of positively charged protons and negatively charged electrons', 'Charges cancel out'],
      ['Periodic Table', 'How did Mendeleev overcome problems when arranging elements by atomic weight?', 'He left gaps for undiscovered elements and swapped some pairs so elements with similar properties aligned in groups', 'Predicted properties of missing elements'],
      ['Periodic Table', 'Why does reactivity increase down Group 1 (alkali metals)?', 'The outer electron is further from the nucleus with more shielding, so it is lost more easily', 'Larger atomic radius = weaker attraction'],
      ['Periodic Table', 'What happens to the boiling point as you go down Group 7 (halogens)?', 'Boiling point increases because molecules get larger and intermolecular forces become stronger', 'Fluorine is gas, iodine is solid'],
      ['Bonding & Structure', 'What is an ionic bond?', 'Strong electrostatic force of attraction between oppositely charged ions', 'Occurs between metals and non-metals'],
      ['Bonding & Structure', 'Why can ionic compounds conduct electricity when molten or dissolved, but not when solid?', 'When molten or in solution the ions are free to move and carry charge; in a solid they are fixed in a lattice', 'Avoid saying "electrons move" for ionic compounds'],
      ['Bonding & Structure', 'Why does diamond have a very high melting point?', 'It is a giant covalent structure where each carbon forms four strong covalent bonds requiring lots of energy to break', 'Giant covalent lattice'],
      ['Bonding & Structure', 'Why can graphite conduct electricity?', 'Each carbon forms three covalent bonds leaving one delocalised electron per carbon atom free to carry charge', 'Layered hexagonal rings'],
    ];

    for (const [topic, q, a, h] of chemQuestions) {
      insertQuestion.run(chemBankId, topic, q, a, h);
    }

    const histQuestions = [
      ['Medieval Medicine', 'What were the Four Humours proposed by Hippocrates?', 'Blood, phlegm, black bile, and yellow bile', 'Illness was thought to be an imbalance'],
      ['Medieval Medicine', 'What did people in Medieval England believe caused miasma?', 'Bad or poisonous air coming from rotting waste and swamps', 'Smells were blamed for disease'],
      ['Medieval Medicine', 'Why did the Church support the ideas of Galen for over a thousand years?', 'Galen believed the body was designed by a single creator, which matched Christian teaching', 'Questioning Galen risked heresy'],
      ['Renaissance', 'What major discovery did William Harvey publish in 1628?', 'That blood circulates around the body pumped by the heart in a one-way system', 'Disproved Galen on liver making blood'],
      ['Renaissance', 'How did Andreas Vesalius improve anatomical knowledge in 1543?', 'He dissected human bodies himself and published The Fabric of the Human Body, correcting Galen’s mistakes', 'Galen had mostly dissected animals'],
      ['Industrial Revolution', 'What did Louis Pasteur prove with his 1861 Germ Theory?', 'That microorganisms (germs) in the air cause decay and disease, disproving spontaneous generation', 'Swan-neck flask experiment'],
      ['Industrial Revolution', 'How did John Snow prove cholera was spread by water in 1854?', 'He mapped deaths around the Broad Street pump in Soho and had the pump handle removed, stopping the outbreak', 'Before Germ Theory was published'],
      ['Industrial Revolution', 'Which antiseptic did Joseph Lister introduce in 1865 to reduce surgical infections?', 'Carbolic acid spray', 'Applied Pasteur’s ideas to surgery'],
      ['Modern Medicine', 'Who discovered penicillin in 1928, and who mass-produced it in the 1940s?', 'Alexander Fleming discovered it; Howard Florey and Ernst Chain developed mass production', 'Accelerated by World War II'],
      ['Modern Medicine', 'In what year was the NHS founded in Britain, and by which Health Minister?', '1948, introduced by Aneurin Bevan', 'Free healthcare at the point of use'],
    ];

    const histQIds = [];
    for (const [topic, q, a, h] of histQuestions) {
      const r = insertQuestion.run(histBankId, topic, q, a, h);
      histQIds.push({ id: Number(r.lastInsertRowid), topic, q, a, h });
    }

    // 3. Study Packs
    db.prepare(
      `INSERT INTO study_packs (teacher_id, bank_id, class_id, title, share_code, topics_json, instructions, view_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      teacherId,
      bioBankId,
      bioClassId,
      'Year 10 Biology — Paper 1 Core Retrieval Pack',
      'BIO-101',
      JSON.stringify(['Cell Structure', 'Transport in Cells', 'Enzymes & Digestion', 'Circulatory System']),
      'Revise each topic using Flashcards before Friday’s retrieval quiz. Aim to get every card into "Got It" at least twice.',
      34
    );

    db.prepare(
      `INSERT INTO study_packs (teacher_id, bank_id, class_id, title, share_code, topics_json, instructions, view_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      teacherId,
      histBankId,
      histClassId,
      'Medicine Through Time — Key Discoveries Pack',
      'HIS-204',
      JSON.stringify(['Medieval Medicine', 'Renaissance', 'Industrial Revolution', 'Modern Medicine']),
      'Focus on dates, key individuals, and why each breakthrough changed medical understanding.',
      19
    );

    // 4. Quizzes
    const bioQuizRes = db
      .prepare(
        `INSERT INTO quizzes (teacher_id, bank_id, class_id, title, share_code, topics_json, allow_self_mark, allow_revise, is_locked, due_date)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`
      )
      .run(
        teacherId,
        bioBankId,
        bioClassId,
        'Week 6 Retrieval: Cells, Osmosis & Enzymes',
        'RF-1042',
        JSON.stringify(['Cell Structure', 'Transport in Cells', 'Enzymes & Digestion', 'Circulatory System']),
        '2026-12-14'
      );
    const bioQuizId = Number(bioQuizRes.lastInsertRowid);

    // Select 8 targeted questions for the Biology Quiz
    const selectedBioIdx = [0, 1, 5, 6, 7, 9, 11, 12];
    const insertQQ = db.prepare(
      `INSERT INTO quiz_questions (quiz_id, question_id, position, topic, question_text, model_answer, hint)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const quizQRows = [];
    selectedBioIdx.forEach((idx, pos) => {
      const q = bioQIds[idx];
      const r = insertQQ.run(bioQuizId, q.id, pos + 1, q.topic, q.q, q.a, q.h);
      quizQRows.push({ ...q, id: Number(r.lastInsertRowid) });
    });

    // Second quiz (History — open for fresh attempts)
    const histQuizRes = db
      .prepare(
        `INSERT INTO quizzes (teacher_id, bank_id, class_id, title, share_code, topics_json, allow_self_mark, allow_revise, is_locked, due_date)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`
      )
      .run(
        teacherId,
        histBankId,
        histClassId,
        'Medicine Retrieval Check #2: Germ Theory & NHS',
        'RF-2088',
        JSON.stringify(['Medieval Medicine', 'Industrial Revolution', 'Modern Medicine']),
        '2026-12-18'
      );
    const histQuizId = Number(histQuizRes.lastInsertRowid);
    [0, 1, 5, 6, 7, 8].forEach((idx, pos) => {
      const q = histQIds[idx];
      insertQQ.run(histQuizId, q.id, pos + 1, q.topic, q.q, q.a, q.h);
    });

    // 5. Realistic Student Submissions for RF-1042 (with authentic misconceptions & moderation flags!)
    const sampleSubmissions = [
      {
        name: 'Amara Okafor',
        moderated: true,
        answers: [
          ['Site of protein synthesis', 1, 1],
          ['Mitochondria', 1, 1],
          ['Net movement of particles from high concentration to low concentration', 1, 1],
          ['Diffusion of water from a dilute solution to a concentrated solution across a partially permeable membrane', 1, 1],
          ['Moves substances from low to high concentration using energy from respiration', 1, 1],
          ['It denatures so the active site changes shape and the substrate cannot fit', 1, 1],
          ['Neutralises stomach acid and emulsifies fats for lipase', 1, 1],
          ['Needs to pump blood at higher pressure around the whole body', 1, 1],
        ],
      },
      {
        name: 'Oliver Bennett',
        moderated: false,
        answers: [
          ['Makes proteins in the cell', 1, null],
          ['Mitochondria', 1, null],
          ['Movement of particles from high to low concentration', 1, null],
          ['Movement of water through a membrane', 1, null], // Slightly vague
          ['Uses energy to move particles from low to high concentration', 1, null],
          ['The enzyme dies because it is too hot', 1, null], // Classic Biology misconception! Marked self right -> flagged/needs override!
          ['Breaks down fats into fatty acids', 0, null], // Common misconception (thinks bile is an enzyme)
          ['Pumps blood further around the whole body at higher pressure', 1, null],
        ],
      },
      {
        name: 'Priya Patel',
        moderated: true,
        answers: [
          ['Protein synthesis', 1, 1],
          ['Mitochondria', 1, 1],
          ['Net movement of particles from higher to lower concentration', 1, 1],
          ['Diffusion of water from dilute to concentrated solution through a partially permeable membrane', 1, 1],
          ['Moves against concentration gradient using energy', 1, 1],
          ['Active site changes shape (denatures) so substrate cannot bind', 1, 1],
          ['Neutralises acid and emulsifies fats to increase surface area', 1, 1],
          ['Left side pumps blood to the lungs only', 0, 0],
        ],
      },
      {
        name: 'Lucas Hargreaves',
        moderated: false,
        answers: [
          ['Stores DNA', 0, null],
          ['Mitochondria', 1, null],
          ['Spreading out of particles from high to low', 1, null],
          ['Diffusion of water from high to low concentration', 0, null],
          ['I forgot', 1, null], // Deliberate dishonest self-mark -> auto-flagged!
          ['It gets killed by heat', 0, null],
          ['Neutralises stomach acid', 0, null],
          ['It pumps blood to the whole body so needs more pressure', 1, null],
        ],
      },
      {
        name: 'Sofia Alvarez',
        moderated: true,
        answers: [
          ['Site of protein synthesis', 1, 1],
          ['Mitochondria', 1, 1],
          ['Net movement of particles from high to low concentration', 1, 1],
          ['Diffusion of water through a partially permeable membrane from dilute to concentrated solution', 1, 1],
          ['Moves substances against gradient using energy from respiration', 1, 1],
          ['Enzyme denatures and the active site changes shape', 1, 1],
          ['Emulsifies lipids and neutralises hydrochloric acid', 1, 1],
          ['Pumps blood around the entire body at higher pressure', 1, 1],
        ],
      },
      {
        name: 'Ethan Gallagher',
        moderated: false,
        answers: [
          ['Makes protein', 1, null],
          ['Chloroplast', 0, null],
          ['Particles moving from high to low concentration', 1, null],
          ['Water moving across a partially permeable membrane from dilute to concentrated', 0, null], // Overly harsh self-mark -> auto-flagged!
          ['Moving particles without energy', 0, null],
          ['The enzyme dies and stops working', 0, null],
          ['Digests fat molecules', 0, null],
          ['Because it has more blood in it', 0, null],
        ],
      },
      {
        name: 'Maya Chen',
        moderated: true,
        answers: [
          ['Protein synthesis', 1, 1],
          ['Mitochondria', 1, 1],
          ['Net movement from high concentration to low concentration', 1, 1],
          ['Water diffuses from dilute to concentrated across a partially permeable membrane', 1, 1],
          ['Against concentration gradient and needs energy from respiration', 1, 1],
          ['Enzyme denatures so active site no longer fits substrate', 1, 1],
          ['Breaks down fat into smaller droplets and neutralises stomach acid', 1, 1],
          ['Left ventricle pumps blood to the whole body', 1, 1],
        ],
      },
      {
        name: 'Noah Whitaker',
        moderated: false,
        answers: [
          ['Protein synthesis', 1, null],
          ['Mitochondria', 1, null],
          ['High to low concentration movement of particles', 1, null],
          ['Diffusion of water molecules from dilute to concentrated across a partially permeable membrane', 1, null],
          ['Needs energy to go low to high', 1, null],
          ['Enzyme melts', 0, null],
          ['Neutralises acid and turns fat into small droplets', 1, null],
          ['Needs higher pressure to pump blood around the whole body', 1, null],
        ],
      },
      {
        name: 'Zara Hussain',
        moderated: false,
        answers: [
          ['Makes proteins', 1, null],
          ['Mitochondria', 1, null],
          ['Net movement of particles down a concentration gradient', 1, null],
          ['Water moving from dilute to concentrated through partially permeable membrane', 1, null],
          ['Active transport uses energy to move substances from low to high', 1, null],
          ['It denatures so active site changes shape', 1, null],
          ['Digests fats into glycerol', 0, null],
          ['Pumps blood further to the body', 1, null],
        ],
      },
      {
        name: 'Theo MacLeod',
        moderated: false,
        answers: [
          ['Controls the cell', 0, null],
          ['Mitochondria', 1, null],
          ['Movement of particles', 0, null],
          ['Water diffusion', 0, null],
          ['Moves things faster', 1, null], // Flagged low similarity!
          ['The enzyme dies', 0, null],
          ['Not sure', 0, null],
          ['To push blood harder to the whole body', 1, null],
        ],
      },
    ];

    const insertSub = db.prepare(
      `INSERT INTO quiz_submissions
       (quiz_id, student_id, student_name, submitted_at, self_marked_at, self_mark_score, moderated_score, total_questions, moderation_status, moderated_at)
       VALUES (?, ?, ?, datetime('now', ?), datetime('now', ?), ?, ?, ?, ?, ?)`
    );
    const insertAns = db.prepare(
      `INSERT INTO submission_answers
       (submission_id, quiz_question_id, student_answer, similarity_score, self_mark, teacher_mark, final_mark, is_flagged)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    sampleSubmissions.forEach((sub, idx) => {
      const timeOffset = `-${(12 - idx) * 2} hours`;
      let selfScore = 0;
      let modScore = 0;
      const preparedAnswers = sub.answers.map(([ansText, selfMark, teacherMark], qIdx) => {
        const qq = quizQRows[qIdx];
        const sim = calculateSimilarity(ansText, qq.a);
        const finalMark = teacherMark !== null ? teacherMark : selfMark;
        const flagged = teacherMark !== null ? 0 : shouldFlagDiscrepancy(ansText, selfMark, sim);
        selfScore += selfMark;
        modScore += finalMark;
        return { qqId: qq.id, ansText, sim, selfMark, teacherMark, finalMark, flagged };
      });

      const subRes = insertSub.run(
        bioQuizId,
        bioStudentIds[sub.name] || null,
        sub.name,
        timeOffset,
        timeOffset,
        selfScore,
        modScore,
        quizQRows.length,
        sub.moderated ? 'moderated' : 'pending',
        sub.moderated ? new Date().toISOString() : null
      );
      const submissionId = Number(subRes.lastInsertRowid);

      for (const a of preparedAnswers) {
        insertAns.run(
          submissionId,
          a.qqId,
          a.ansText,
          a.sim,
          a.selfMark,
          a.teacherMark,
          a.finalMark,
          a.flagged
        );
      }
    });

    // Seed initial WCF Notes for the Biology Quiz
    db.prepare(
      `INSERT INTO wcf_notes (quiz_id, praise_notes, misconception_notes, reteach_actions, shoutouts)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      bioQuizId,
      'Strong recall of organelle functions (90%+ on mitochondria) and clear definitions of diffusion across the class.',
      '1. Several students wrote that enzymes "die" at high temperatures instead of "denature" (enzymes are proteins, not living cells).\n2. Confusion between emulsifying fats (physical) and digesting fats (chemical by lipase) in the bile question.',
      '• 5-minute hinge reteach: model enzyme active site denaturing on the mini-whiteboards.\n• Clarify bile = emulsification + neutralisation (not an enzyme!).\n• Follow-up Do Now using Whiteboard Mode on Transport & Enzymes next Monday.',
      'Amara O., Sofia A., and Maya C. for 100% precision on key scientific terminology!'
    );
  });

  return true;
}

if (require.main === module) {
  const seeded = seedIfEmpty();
  console.log(seeded ? 'RecallFlow database seeded successfully.' : 'Database already populated.');
}

module.exports = { seedIfEmpty };
